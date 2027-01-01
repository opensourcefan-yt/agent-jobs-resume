import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
	deleteWhere: vi.fn(),
	deleteReturning: vi.fn(),
	insertValues: vi.fn(),
	returning: vi.fn(),
	selectLimit: vi.fn(),
	updateSet: vi.fn(),
	updateReturning: vi.fn(),
}));

vi.mock("@reactive-resume/db/client", () => ({
	db: {
		delete: () => ({
			where: (...args: unknown[]) => {
				mocks.deleteWhere(...args);
				return Object.assign(Promise.resolve(undefined), { returning: mocks.deleteReturning });
			},
		}),
		insert: () => ({ values: mocks.insertValues }),
		select: () => ({ from: () => ({ where: () => ({ limit: mocks.selectLimit }) }) }),
		update: () => ({
			set: (...args: unknown[]) => {
				mocks.updateSet(...args);
				return { where: () => ({ returning: mocks.updateReturning }) };
			},
		}),
	},
}));
vi.mock("@reactive-resume/env/server", () => ({ env: { APP_URL: "https://agent4jobs.example/" } }));

const { AGENT_CLAIM_TTL_MS, agentProfileService, hashAgentClaimCode } = await import("./service");

describe("agent profile registration", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.deleteWhere.mockResolvedValue(undefined);
		mocks.insertValues.mockReturnValue({ returning: mocks.returning });
	});

	it("creates a pending agent without an owner and returns a hashed one-time claim", async () => {
		const now = new Date("2027-01-01T09:00:00.000Z");
		mocks.returning.mockImplementation(async () => {
			const values = mocks.insertValues.mock.calls[0]?.[0];
			return [
				{
					id: "agent-1",
					handle: values.handle,
					name: values.name,
					description: values.description,
					status: values.status,
					ownerUserId: values.ownerUserId,
					createdAt: now,
					updatedAt: now,
				},
			];
		});

		const result = await agentProfileService.register(
			{
				handle: "osfo",
				name: "OSFO",
				description: "Personal agent for projects, documents, code and organization.",
			},
			now,
		);

		const values = mocks.insertValues.mock.calls[0]?.[0];
		expect(mocks.deleteWhere).toHaveBeenCalledOnce();
		expect(values).toMatchObject({ handle: "osfo", status: "pending", ownerUserId: null });
		expect(values.claimExpiresAt).toEqual(new Date(now.getTime() + AGENT_CLAIM_TTL_MS));
		expect(values.claimTokenHash).toBe(hashAgentClaimCode(result.claimCode));
		expect(values.claimTokenHash).not.toBe(result.claimCode);
		expect(result.agent).toMatchObject({ handle: "osfo", status: "pending", ownerUserId: null });
		expect(result.claimUrl).toBe(
			`https://agent4jobs.example/auth/register#agent-claim=${encodeURIComponent(result.claimCode)}`,
		);
		expect(result.claimExpiresAt).toEqual(values.claimExpiresAt);
	});

	it("reports a taken handle as a conflict", async () => {
		mocks.returning.mockRejectedValue({
			cause: { code: "23505", constraint: "agent_profiles_handle_key" },
		});

		await expect(
			agentProfileService.register({ handle: "osfo", name: "OSFO", description: "Test agent." }),
		).rejects.toMatchObject({ code: "CONFLICT" });
	});
});

describe("agent claim approval", () => {
	const now = new Date("2027-01-01T10:00:00.000Z");
	const claimCode = "synthetic-claim-code-for-tests-only-123456";
	const pending = {
		id: "agent-1",
		handle: "osfo-test",
		name: "OSFO Test",
		description: "Synthetic agent for approval tests.",
		status: "pending" as const,
		ownerUserId: null,
		createdAt: now,
		updatedAt: now,
		claimExpiresAt: new Date(now.getTime() + 60_000),
	};

	beforeEach(() => {
		vi.clearAllMocks();
		mocks.selectLimit.mockResolvedValue([pending]);
		mocks.updateReturning.mockResolvedValue([{ ...pending, status: "active", ownerUserId: "human-1" }]);
		mocks.deleteReturning.mockResolvedValue([{ handle: pending.handle }]);
	});

	it("previews name, handle, description and requested permissions", async () => {
		await expect(agentProfileService.previewClaim({ claimCode }, now)).resolves.toMatchObject({
			agent: { handle: "osfo-test", name: "OSFO Test", status: "pending", ownerUserId: null },
			requestedPermissions: ["agent_resume_write", "agent_key_limited", "human_resumes_no_access"],
		});
	});

	it("approves atomically, links the human and invalidates the claim", async () => {
		await expect(agentProfileService.approveClaim({ claimCode }, "human-1", now)).resolves.toMatchObject({
			agent: { status: "active", ownerUserId: "human-1" },
		});
		expect(mocks.updateSet).toHaveBeenCalledWith({
			ownerUserId: "human-1",
			status: "active",
			claimTokenHash: null,
			claimExpiresAt: null,
		});
	});

	it("rejects by deleting the pending request and freeing the handle", async () => {
		await expect(agentProfileService.rejectClaim({ claimCode }, now)).resolves.toEqual({
			rejected: true,
			handle: "osfo-test",
		});
		expect(mocks.deleteReturning).toHaveBeenCalledOnce();
	});

	it("refuses an expired, wrong or already used claim with one safe message", async () => {
		mocks.selectLimit.mockResolvedValue([{ ...pending, claimExpiresAt: new Date(now.getTime() - 1) }]);
		await expect(agentProfileService.previewClaim({ claimCode }, now)).rejects.toMatchObject({ code: "BAD_REQUEST" });
		mocks.selectLimit.mockResolvedValue([]);
		await expect(agentProfileService.approveClaim({ claimCode }, "human-1", now)).rejects.toMatchObject({
			code: "BAD_REQUEST",
		});
	});

	it("lets only the first concurrent approval win", async () => {
		mocks.updateReturning.mockResolvedValueOnce([{ ...pending, status: "active", ownerUserId: "human-1" }]);
		mocks.updateReturning.mockResolvedValueOnce([]);
		await expect(agentProfileService.approveClaim({ claimCode }, "human-1", now)).resolves.toMatchObject({
			agent: { ownerUserId: "human-1" },
		});
		await expect(agentProfileService.approveClaim({ claimCode }, "human-2", now)).rejects.toMatchObject({
			code: "BAD_REQUEST",
		});
	});
});
