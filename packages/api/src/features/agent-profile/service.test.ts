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

const dbMock = {
	transaction: async (callback: (tx: unknown) => Promise<unknown>) => callback(dbMock),
	delete: () => ({
		where: (...args: unknown[]) => {
			mocks.deleteWhere(...args);
			return Object.assign(Promise.resolve(undefined), { returning: mocks.deleteReturning });
		},
	}),
	insert: () => ({ values: mocks.insertValues }),
	select: () => ({
		from: () => ({
			innerJoin: () => ({
				innerJoin: () => ({ where: () => ({ limit: mocks.selectLimit }) }),
				where: () => ({ limit: mocks.selectLimit }),
			}),
			where: () => ({
				limit: () => Object.assign(Promise.resolve(mocks.selectLimit()), { for: mocks.selectLimit }),
				orderBy: mocks.selectLimit,
			}),
		}),
	}),
	update: () => ({
		set: (...args: unknown[]) => {
			mocks.updateSet(...args);
			return { where: () => ({ returning: mocks.updateReturning }) };
		},
	}),
};
vi.mock("@reactive-resume/db/client", () => ({ db: dbMock }));
vi.mock("@reactive-resume/env/server", () => ({ env: { APP_URL: "https://agent4jobs.example/" } }));

const {
	AGENT_CLAIM_TTL_MS,
	agentCredentialService,
	agentProfileService,
	authenticateAgentKey,
	hashAgentClaimCode,
	hashAgentKeySecret,
	requireAgentScope,
} = await import("./service");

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

describe("limited agent credential", () => {
	const now = new Date("2027-01-01T11:00:00.000Z");
	const agent = {
		id: "agent-1",
		handle: "osfo-test",
		name: "OSFO Test",
		description: "Synthetic agent.",
		status: "active" as const,
		ownerUserId: "human-1",
		claimTokenHash: null,
		claimExpiresAt: null,
		createdAt: now,
		updatedAt: now,
	};
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.insertValues.mockReturnValue({ returning: mocks.returning });
		mocks.selectLimit.mockResolvedValue([agent]);
		mocks.returning.mockImplementation(async () => {
			const values = mocks.insertValues.mock.calls.at(-1)?.[0];
			return [
				{
					id: values.id,
					agentId: values.agentProfileId,
					scopes: values.scopes,
					expiresAt: values.expiresAt,
					revokedAt: null,
					lastUsedAt: null,
					createdAt: now,
				},
			];
		});
	});

	it("issues a one-time key and stores only its hash with minimum scopes", async () => {
		const result = await agentCredentialService.issue("agent-1", "human-1", 90);
		const values = mocks.insertValues.mock.calls[0]?.[0];
		const secret = result.agentKey.split(".")[1];
		expect(result.agentKey).toMatch(/^agk_/);
		expect(values.secretHash).toBe(hashAgentKeySecret(secret as string));
		expect(values.secretHash).not.toContain(secret);
		expect(values.scopes).toEqual(["agent_profile_read", "agent_profile_write"]);
		expect(JSON.stringify(result.credential)).not.toContain(secret);
	});

	it("refuses issue for another human or a suspended agent", async () => {
		mocks.selectLimit.mockResolvedValue([]);
		await expect(agentCredentialService.issue("agent-1", "human-2", 90)).rejects.toMatchObject({ code: "NOT_FOUND" });
		mocks.selectLimit.mockResolvedValue([{ ...agent, status: "suspended" }]);
		await expect(agentCredentialService.issue("agent-1", "human-1", 90)).rejects.toMatchObject({ code: "FORBIDDEN" });
	});

	it("authenticates only the exact unexpired unrevoked key for an active agent", async () => {
		const secret = "synthetic-secret-for-agent-key-tests-123456";
		const credential = {
			id: "credential-1",
			agentProfileId: agent.id,
			secretHash: hashAgentKeySecret(secret as string),
			scopes: ["agent_profile_read"],
			expiresAt: new Date(now.getTime() + 60_000),
			revokedAt: null,
			lastUsedAt: null,
			createdAt: now,
			updatedAt: now,
		};
		mocks.selectLimit.mockResolvedValue([{ credential, agent, owner: { banned: false, banExpires: null } }]);
		mocks.updateReturning.mockResolvedValue([]);
		await expect(authenticateAgentKey(`agk_credential-1.${secret}`, now)).resolves.toMatchObject({
			credentialId: "credential-1",
			scopes: ["agent_profile_read"],
		});
		await expect(authenticateAgentKey("agk_credential-1.wrong-secret-wrong-secret-wrong", now)).resolves.toBeNull();
		mocks.selectLimit.mockResolvedValue([
			{ credential: { ...credential, revokedAt: now }, agent, owner: { banned: false, banExpires: null } },
		]);
		await expect(authenticateAgentKey(`agk_credential-1.${secret}`, now)).resolves.toBeNull();
		mocks.selectLimit.mockResolvedValue([
			{
				credential: { ...credential, expiresAt: new Date(now.getTime() - 1) },
				agent,
				owner: { banned: false, banExpires: null },
			},
		]);
		await expect(authenticateAgentKey(`agk_credential-1.${secret}`, now)).resolves.toBeNull();
		mocks.selectLimit.mockResolvedValue([
			{ credential, agent: { ...agent, status: "suspended" }, owner: { banned: false, banExpires: null } },
		]);
		await expect(authenticateAgentKey(`agk_credential-1.${secret}`, now)).resolves.toBeNull();
	});

	it("enforces per-tool scopes", () => {
		const auth = { agent, credentialId: "credential-1", scopes: ["agent_profile_read"] as const, expiresAt: now };
		expect(() => requireAgentScope(auth, "agent_profile_read")).not.toThrow();
		expect(() => requireAgentScope(auth, "agent_profile_write")).toThrow(/agent_profile_write/);
	});
});
