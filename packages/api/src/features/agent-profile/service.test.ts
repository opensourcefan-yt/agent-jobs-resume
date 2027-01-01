import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
	deleteWhere: vi.fn(),
	insertValues: vi.fn(),
	returning: vi.fn(),
}));

vi.mock("@reactive-resume/db/client", () => ({
	db: {
		delete: () => ({ where: mocks.deleteWhere }),
		insert: () => ({ values: mocks.insertValues }),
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
