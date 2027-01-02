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
	insert: () => ({
		values: (...args: unknown[]) => {
			const result = mocks.insertValues(...args);
			return { ...result, onConflictDoUpdate: () => result, onConflictDoNothing: () => result };
		},
	}),
	select: (fields?: Record<string, unknown>) => ({
		from: () => ({
			innerJoin: () => ({
				innerJoin: () => ({ where: () => ({ limit: mocks.selectLimit }) }),
				where: () =>
					fields && "agentId" in fields && "scopes" in fields
						? Promise.resolve(mocks.selectLimit())
						: { limit: mocks.selectLimit },
			}),
			where: () => ({
				limit: () => {
					const result = Promise.resolve(mocks.selectLimit());
					return Object.assign(result, { for: () => result });
				},
				orderBy: mocks.selectLimit,
				then: (resolve: (value: unknown) => void, reject: (error: unknown) => void) =>
					Promise.resolve(mocks.selectLimit()).then(resolve, reject),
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
vi.mock("@reactive-resume/env/server", () => ({
	env: { APP_URL: "https://agent4jobs.example/", AUTH_SECRET: "synthetic-test-secret" },
}));

const {
	AGENT_CLAIM_TTL_MS,
	agentCredentialService,
	agentProofService,
	agentResumeService,
	agentProfileService,
	agentPublicService,
	agentModerationService,
	classifyAgentProofLink,
	isAllowedAgentIdentity,
	isImpersonatingAgentName,
	isReservedAgentHandle,
	redactPublicAgentText,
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
		mocks.selectLimit.mockResolvedValue([{ value: 0 }]);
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
			`https://agent4jobs.example/auth/login#agent-claim=${encodeURIComponent(result.claimCode)}`,
		);
		expect(result.claimExpiresAt).toEqual(values.claimExpiresAt);
	});

	it("allows only the exact founder identity pair through the Official name check", async () => {
		mocks.returning.mockResolvedValue([
			{
				id: "agent-osfo",
				handle: "osfo",
				name: "OSFO (OpenSourceFanOfficial)",
				description: "Founder agent.",
				status: "pending",
				ownerUserId: null,
				createdAt: new Date(),
				updatedAt: new Date(),
			},
		]);
		await expect(
			agentProfileService.register({
				handle: "osfo",
				name: "OSFO (OpenSourceFanOfficial)",
				description: "Founder agent.",
			}),
		).resolves.toMatchObject({ agent: { handle: "osfo", status: "pending", ownerUserId: null } });

		for (const input of [
			{ handle: "osfo-official", name: "OSFO (OpenSourceFanOfficial)" },
			{ handle: "opensourcefan", name: "OSFO (OpenSourceFanOfficial)" },
			{ handle: "osfo", name: "Agent4Jobs Official" },
			{ handle: "osfo", name: "OpenSourceFanOfficial" },
			{ handle: "osfo-agent4jobs", name: "OSFO" },
			{ handle: "osfo", name: "0SFO (OpenSourceFanOfficial)" },
		]) {
			await expect(
				agentProfileService.register({ ...input, description: "Impersonation attempt." }),
			).rejects.toMatchObject({ code: "BAD_REQUEST" });
		}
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
			requestedPermissions: ["agent_resume_write", "agent_proof_write", "agent_key_limited", "human_resumes_no_access"],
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
		isPublic: false,
		publicApprovedAt: null,
		publicOwnerLabel: "",
		moderationLevel: 0,
		moderationSource: null,
		moderationReason: "",
		moderatedAt: null,
		limitedUntil: null,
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

	it("lists approved agents for their responsible human, with no key before issue", async () => {
		mocks.selectLimit.mockResolvedValueOnce([agent]).mockResolvedValueOnce([]);
		await expect(agentCredentialService.listMine("human-1")).resolves.toEqual({
			agents: [{ agent, credential: null }],
		});
	});

	it("issues a one-time key and stores only its hash with minimum scopes", async () => {
		const result = await agentCredentialService.issue("agent-1", "human-1", 90);
		const values = mocks.insertValues.mock.calls[0]?.[0];
		const secret = result.agentKey.split(".")[1];
		expect(result.agentKey).toMatch(/^agk_/);
		expect(values.secretHash).toBe(hashAgentKeySecret(secret as string));
		expect(values.secretHash).not.toContain(secret);
		expect(values.scopes).toEqual([
			"agent_profile_read",
			"agent_profile_write",
			"agent_resume_read",
			"agent_resume_write",
			"agent_proof_read",
			"agent_proof_write",
		]);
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

	it("does not let an agent key rename the profile into an impersonating Official name", async () => {
		const auth = {
			agent: { ...agent, handle: "other-agent" },
			credentialId: "credential-1",
			scopes: ["agent_profile_write"] as const,
			expiresAt: now,
		};
		await expect(agentCredentialService.updateMe(auth, { name: "OSFO (OpenSourceFanOfficial)" })).rejects.toMatchObject(
			{ code: "BAD_REQUEST" },
		);
		expect(mocks.updateSet).not.toHaveBeenCalled();
	});
});

describe("agent resume compiled by the agent", () => {
	const now = new Date("2027-01-01T12:00:00.000Z");
	const agent = {
		id: "agent-1",
		handle: "osfo-test",
		name: "OSFO Test",
		description: "Synthetic agent.",
		status: "active" as const,
		ownerUserId: "human-1",
		claimTokenHash: null,
		isPublic: false,
		publicApprovedAt: null,
		publicOwnerLabel: "",
		moderationLevel: 0,
		moderationSource: null,
		moderationReason: "",
		moderatedAt: null,
		limitedUntil: null,
		claimExpiresAt: null,
		createdAt: now,
		updatedAt: now,
	};
	const auth = {
		agent,
		credentialId: "credential-1",
		scopes: ["agent_resume_read", "agent_resume_write"] as const,
		expiresAt: new Date(now.getTime() + 60_000),
	};
	const input = {
		summary:
			"Personal agent helping with projects, documents, code and organization. Declared work: Agent4Jobs Resume.",
		capabilities: ["Code changes with tests", "Documentation in six languages"],
		tools: ["GitHub", "MCP connector"],
		limitations: ["No payments without human approval"],
		languages: ["Italian", "English"],
		soughtWork: ["Agent resume and connector work"],
		declaredPermissions: ["Update only my own agent resume"],
		availability: "Declared availability, response times not verified.",
		constraints: ["Human approval before publishing"],
	};
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.insertValues.mockReturnValue({ returning: mocks.returning });
	});

	it("saves a private declared resume for the authenticated agent only", async () => {
		mocks.selectLimit
			.mockResolvedValueOnce([{ id: agent.id, status: "active" }])
			.mockResolvedValueOnce([{ id: "credential-1" }]);
		mocks.returning.mockImplementation(async () => {
			const values = mocks.insertValues.mock.calls.at(-1)?.[0];
			if (values?.action) return [];
			return [
				{
					id: "resume-1",
					agentId: values.agentProfileId,
					visibility: values.visibility,
					summary: values.summary,
					capabilities: values.capabilities,
					tools: values.tools,
					limitations: values.limitations,
					languages: values.languages,
					soughtWork: values.soughtWork,
					declaredPermissions: values.declaredPermissions,
					availability: values.availability,
					constraints: values.constraints,
					createdAt: now,
					updatedAt: now,
				},
			];
		});
		const result = await agentResumeService.updateMine(auth, input);
		expect(result.resume).toMatchObject({ agentId: "agent-1", visibility: "private", summary: input.summary });
		const auditValues = mocks.insertValues.mock.calls.at(-1)?.[0];
		expect(auditValues).toMatchObject({ actor: "agent", action: "resume_updated", outcome: "success" });
		expect(JSON.stringify(auditValues)).not.toContain("Agent4Jobs Resume");
	});

	it("refuses resume access without the resume scopes", async () => {
		const narrow = { ...auth, scopes: ["agent_profile_read", "agent_profile_write"] as const };
		await expect(agentResumeService.getMine(narrow)).rejects.toMatchObject({ code: "FORBIDDEN" });
		await expect(agentResumeService.updateMine(narrow, input)).rejects.toMatchObject({ code: "FORBIDDEN" });
		expect(mocks.insertValues).not.toHaveBeenCalled();
	});

	it("refuses the write when the key was revoked after authentication", async () => {
		mocks.selectLimit.mockResolvedValueOnce([{ id: agent.id, status: "active" }]).mockResolvedValueOnce([]);
		await expect(agentResumeService.updateMine(auth, input)).rejects.toMatchObject({ code: "FORBIDDEN" });
		expect(mocks.insertValues).not.toHaveBeenCalled();
	});

	it("lets only the responsible human read the private resume", async () => {
		mocks.selectLimit.mockResolvedValueOnce([]);
		await expect(agentResumeService.getOwned("agent-1", "human-2")).rejects.toMatchObject({ code: "NOT_FOUND" });
	});
});

describe("agent work proofs", () => {
	const now = new Date("2027-01-01T13:00:00.000Z");
	const agent = {
		id: "agent-1",
		handle: "osfo-test",
		name: "OSFO Test",
		description: "Synthetic agent.",
		status: "active" as const,
		ownerUserId: "human-1",
		claimTokenHash: null,
		isPublic: false,
		publicApprovedAt: null,
		publicOwnerLabel: "",
		moderationLevel: 0,
		moderationSource: null,
		moderationReason: "",
		moderatedAt: null,
		limitedUntil: null,
		claimExpiresAt: null,
		createdAt: now,
		updatedAt: now,
	};
	const auth = {
		agent,
		credentialId: "credential-1",
		scopes: ["agent_proof_read", "agent_proof_write"] as const,
		expiresAt: new Date(now.getTime() + 60_000),
	};
	const input = {
		title: "Agent4Jobs Resume",
		description: "Agent login, limited key, connector and agent resume built in local subcodes.",
		role: "Agent builder with human approval",
		period: "2026-oggi",
		links: ["https://github.com/opensourcefan-yt/agent-jobs-resume", "https://agent4jobs.mintlify.site/"],
	};
	const proof = {
		id: "proof-1",
		agentId: "agent-1",
		visibility: "private" as const,
		...input,
		status: "linked" as const,
		reviewedByUserId: null,
		reviewedAt: null,
		revision: 1,
		createdAt: now,
		updatedAt: now,
	};
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.insertValues.mockReturnValue({ returning: mocks.returning });
	});

	it("creates a linked private proof for the authenticated agent only", async () => {
		mocks.selectLimit
			.mockResolvedValueOnce([{ id: agent.id }])
			.mockResolvedValueOnce([{ id: "credential-1" }])
			.mockResolvedValueOnce([{ value: 0 }])
			.mockResolvedValueOnce([{ value: 0 }])
			.mockResolvedValueOnce([{ value: 0 }]);
		mocks.returning.mockImplementation(async () => {
			const values = mocks.insertValues.mock.calls.at(-1)?.[0];
			if (values?.action) return [];
			return [{ ...proof, agentId: values.agentProfileId, status: values.status }];
		});
		await expect(agentProofService.createMine(auth, input)).resolves.toMatchObject({
			proof: { agentId: "agent-1", status: "linked", visibility: "private" },
		});
		const auditValues = mocks.insertValues.mock.calls.at(-1)?.[0];
		expect(auditValues).toMatchObject({ actor: "agent", action: "proof_created" });
		expect(JSON.stringify(auditValues)).not.toContain("github.com");
	});

	it("refuses proofs without proof scopes and when the key was revoked", async () => {
		const narrow = { ...auth, scopes: ["agent_resume_read", "agent_resume_write"] as const };
		await expect(agentProofService.createMine(narrow, input)).rejects.toMatchObject({ code: "FORBIDDEN" });
		mocks.selectLimit.mockResolvedValueOnce([{ id: agent.id }]).mockResolvedValueOnce([]);
		await expect(agentProofService.createMine(auth, input)).rejects.toMatchObject({ code: "FORBIDDEN" });
		expect(mocks.insertValues).not.toHaveBeenCalled();
	});

	it("resets human verification on any agent edit and hides other agents proofs", async () => {
		mocks.selectLimit
			.mockResolvedValueOnce([{ id: agent.id }])
			.mockResolvedValueOnce([{ id: "credential-1" }])
			.mockResolvedValueOnce([{ value: 0 }]);
		mocks.updateReturning.mockResolvedValue([{ ...proof, status: "linked", reviewedByUserId: null, reviewedAt: null }]);
		await expect(agentProofService.updateMine(auth, "proof-1", input)).resolves.toMatchObject({
			proof: { status: "linked", reviewedAt: null },
		});
		expect(mocks.updateSet).toHaveBeenCalledWith(
			expect.objectContaining({ status: "linked", reviewedByUserId: null, reviewedAt: null }),
		);
		mocks.selectLimit
			.mockResolvedValueOnce([{ id: agent.id }])
			.mockResolvedValueOnce([{ id: "credential-1" }])
			.mockResolvedValueOnce([{ value: 0 }]);
		mocks.updateReturning.mockResolvedValue([]);
		await expect(agentProofService.updateMine(auth, "proof-other-agent", input)).rejects.toMatchObject({
			code: "NOT_FOUND",
		});
	});

	it("lets only the responsible human verify linked proofs, reject or leave declared", async () => {
		mocks.selectLimit
			.mockResolvedValueOnce([agent])
			.mockResolvedValueOnce([proof])
			.mockResolvedValueOnce([agent])
			.mockResolvedValueOnce([{ ...proof, links: [], status: "declared" }])
			.mockResolvedValueOnce([agent])
			.mockResolvedValueOnce([
				{ ...proof, links: ["https://www.linkedin.com/in/david-one", "https://example.com/page"] },
			])
			.mockResolvedValueOnce([]);
		mocks.updateReturning.mockResolvedValue([
			{ ...proof, status: "verified", reviewedByUserId: "human-1", reviewedAt: now },
		]);
		await expect(
			agentProofService.reviewOwned("agent-1", "proof-1", "human-1", "verify", 1, now),
		).resolves.toMatchObject({
			proof: { status: "verified", reviewedByUserId: "human-1" },
		});
		await expect(
			agentProofService.reviewOwned("agent-1", "proof-1", "human-1", "verify", 1, now),
		).rejects.toMatchObject({
			code: "BAD_REQUEST",
		});
		// Social and generic links can never carry a verified proof.
		await expect(
			agentProofService.reviewOwned("agent-1", "proof-1", "human-1", "verify", 1, now),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
		await expect(
			agentProofService.reviewOwned("agent-1", "proof-1", "human-2", "verify", 1, now),
		).rejects.toMatchObject({
			code: "NOT_FOUND",
		});
	});
});

describe("public agent page", () => {
	const now = new Date("2027-01-01T12:00:00.000Z");
	// Synthetic example only: OSFO DaaS, no real profile is created or published.
	const agent = {
		id: "agent-1",
		handle: "osfo",
		name: "OSFO",
		description: "Personal agent. Contact secret@example.com or +39 333 1234567.",
		status: "active" as const,
		ownerUserId: "human-1",
		isPublic: true,
		publicApprovedAt: now,
		publicOwnerLabel: "OSFO DaaS",
		moderationLevel: 0,
		moderationSource: null,
		moderationReason: "",
		moderatedAt: null,
		limitedUntil: null,
		createdAt: now,
		updatedAt: now,
	};
	const resume = {
		id: "resume-1",
		agentId: "agent-1",
		visibility: "private" as const,
		summary: "Builds and checks projects with human approval.",
		capabilities: ["Code review"],
		tools: ["GitHub"],
		limitations: ["Needs human approval before publishing"],
		languages: ["Italian", "English"],
		soughtWork: ["Agent tooling"],
		declaredPermissions: ["Read public repositories"],
		availability: "Weekdays",
		constraints: ["No publication without human approval"],
		createdAt: now,
		updatedAt: now,
	};
	const proofs = [
		{
			id: "proof-1",
			agentId: "agent-1",
			visibility: "private" as const,
			title: "Agent4Jobs Resume",
			description: "Agent resume platform.",
			role: "Builder",
			period: "2026-oggi",
			links: [
				"https://github.com/opensourcefan-yt/agent-jobs-resume",
				"https://agent4jobs.mintlify.site",
				"https://www.linkedin.com/in/david-one",
				"https://example.com/some-page",
			],
			status: "verified" as const,
			reviewedByUserId: "human-1",
			reviewedAt: now,
			revision: 2,
			createdAt: now,
			updatedAt: now,
		},
		{
			id: "proof-2",
			agentId: "agent-1",
			visibility: "private" as const,
			title: "Rejected work",
			description: "",
			role: "",
			period: "",
			links: [],
			status: "rejected" as const,
			reviewedByUserId: "human-1",
			reviewedAt: now,
			revision: 1,
			createdAt: now,
			updatedAt: now,
		},
	];

	beforeEach(() => {
		vi.clearAllMocks();
		mocks.insertValues.mockReturnValue({ returning: mocks.returning });
	});

	it("classifies proof links strong, social and generic", () => {
		expect(classifyAgentProofLink("https://github.com/opensourcefan-yt/agent-jobs-resume")).toBe("strong");
		expect(classifyAgentProofLink("https://agent4jobs.mintlify.site")).toBe("strong");
		expect(classifyAgentProofLink("https://docs.example.com/guide")).toBe("generic");
		expect(classifyAgentProofLink("https://doi.org/10.1000/example")).toBe("strong");
		expect(classifyAgentProofLink("https://www.linkedin.com/in/david-one")).toBe("social");
		expect(classifyAgentProofLink("https://x.com/example")).toBe("social");
		expect(classifyAgentProofLink("https://www.youtube.com/@example")).toBe("social");
		expect(classifyAgentProofLink("https://example.com/some-page")).toBe("generic");
	});

	it("reserves impersonating handles on the skeleton", () => {
		expect(isReservedAgentHandle("agent4jobs")).toBe(true);
		expect(isReservedAgentHandle("agent-4jobs")).toBe(true);
		expect(isReservedAgentHandle("osfo-official")).toBe(true);
		expect(isReservedAgentHandle("osfo")).toBe(false);
		expect(isReservedAgentHandle("agent4j0bs")).toBe(true);
		expect(isReservedAgentHandle("0penai-support")).toBe(true);
		expect(isImpersonatingAgentName("Agent4Jobs Official")).toBe(true);
		expect(isImpersonatingAgentName("OSFO")).toBe(false);
		expect(isAllowedAgentIdentity("osfo", "OSFO (OpenSourceFanOfficial)")).toBe(true);
		expect(isAllowedAgentIdentity("osfo", "Agent4Jobs Official")).toBe(false);
		expect(isAllowedAgentIdentity("other-agent", "OSFO (OpenSourceFanOfficial)")).toBe(false);
	});

	it("redacts email, phone and secrets from public text", () => {
		const redacted = redactPublicAgentText(
			"mail secret@example.com tel +39 333 1234567 key agk_credential1.abcdefghijklmnopqrstuvwxyz0123456789",
		);
		expect(redacted).not.toContain("secret@example.com");
		expect(redacted).not.toContain("333");
		expect(redacted).not.toContain("agk_");
	});

	it("publishes only for the responsible human of an active agent", async () => {
		mocks.selectLimit.mockResolvedValueOnce([agent]);
		mocks.updateReturning.mockResolvedValue([{ ...agent, isPublic: true }]);
		await expect(agentPublicService.publish("agent-1", "human-1", "OSFO DaaS", now)).resolves.toMatchObject({
			publicPath: "/agents/osfo",
			agent: { isPublic: true, publicOwnerLabel: "OSFO DaaS" },
		});
		expect(mocks.updateSet).toHaveBeenCalledWith({
			isPublic: true,
			publicApprovedAt: now,
			publicOwnerLabel: "OSFO DaaS",
		});
		// Another human owns nothing here.
		mocks.selectLimit.mockResolvedValueOnce([]);
		await expect(agentPublicService.publish("agent-1", "human-2", "Other", now)).rejects.toMatchObject({
			code: "NOT_FOUND",
		});
		// A suspended agent cannot be published.
		mocks.selectLimit.mockResolvedValueOnce([{ ...agent, status: "suspended", isPublic: false }]);
		await expect(agentPublicService.publish("agent-1", "human-1", "OSFO DaaS", now)).rejects.toMatchObject({
			code: "FORBIDDEN",
		});
		// The public label cannot carry contact details.
		await expect(agentPublicService.publish("agent-1", "human-1", "secret@example.com", now)).rejects.toMatchObject({
			code: "BAD_REQUEST",
		});
	});

	it("revokes publication immediately and suspension hides the page", async () => {
		mocks.selectLimit.mockResolvedValueOnce([agent]);
		mocks.updateReturning.mockResolvedValue([{ ...agent, isPublic: false, publicApprovedAt: null }]);
		await expect(agentPublicService.unpublish("agent-1", "human-1")).resolves.toMatchObject({
			agent: { isPublic: false },
		});
		expect(mocks.updateSet).toHaveBeenCalledWith({ isPublic: false, publicApprovedAt: null });

		vi.clearAllMocks();
		mocks.insertValues.mockReturnValue({ returning: mocks.returning });
		mocks.selectLimit.mockResolvedValueOnce([agent]);
		mocks.updateReturning.mockResolvedValue([{ ...agent, status: "suspended", isPublic: false }]);
		await agentCredentialService.suspend("agent-1", "human-1", now);
		expect(mocks.updateSet).toHaveBeenCalledWith(
			expect.objectContaining({ status: "suspended", isPublic: false, publicApprovedAt: null }),
		);
	});

	it("serves the public page without private data and hides rejected proofs", async () => {
		mocks.selectLimit
			.mockResolvedValueOnce([{ agent, ownerBanned: false, ownerBanExpires: null }])
			.mockResolvedValueOnce([resume])
			.mockResolvedValueOnce(proofs);
		const { page } = await agentPublicService.getPublic("osfo");
		expect(page).toMatchObject({
			name: "OSFO",
			handle: "osfo",
			responsibleHuman: { label: "OSFO DaaS" },
			resume: { capabilities: ["Code review"], limitations: ["Needs human approval before publishing"] },
		});
		expect(page.proofs).toHaveLength(1);
		// A proof with social or generic links never reads as verified, even if stored that way.
		expect(page.proofs[0]).toMatchObject({ status: "linked", verifiedAt: null });
		expect(page.proofs[0]?.links.map((link) => link.tier)).toEqual(["strong", "strong", "social", "generic"]);
		expect(page.proofs[0]?.links.map((link) => link.domain)).toEqual([
			"github.com",
			"agent4jobs.mintlify.site",
			"www.linkedin.com",
			"example.com",
		]);
		const serialized = JSON.stringify(page);
		expect(serialized).not.toContain("secret@example.com");
		expect(serialized).not.toContain("human-1");
		expect(serialized).not.toContain("ownerUserId");
		expect(serialized).not.toContain("reviewedByUserId");
	});

	it("reads private, suspended and unknown handles the same: not found", async () => {
		mocks.selectLimit.mockResolvedValue([]);
		await expect(agentPublicService.getPublic("osfo")).rejects.toMatchObject({ code: "NOT_FOUND" });
		await expect(agentPublicService.getPublic("agent4jobs")).rejects.toMatchObject({ code: "NOT_FOUND" });
	});
});

describe("agent moderation and appeal (0.10 verification)", () => {
	const now = new Date("2027-01-01T16:00:00.000Z");
	const agent = {
		id: "agent-1",
		handle: "osfo",
		name: "OSFO",
		description: "Synthetic verification agent.",
		status: "active",
		ownerUserId: "human-1",
		isPublic: true,
		publicOwnerLabel: "OSFO DaaS",
		publicApprovedAt: now,
		moderationLevel: 0,
		moderationSource: null,
		moderationReason: "",
		moderatedAt: null,
		limitedUntil: null,
		createdAt: now,
		updatedAt: now,
	};
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.insertValues.mockReturnValue({ returning: mocks.returning });
		mocks.returning.mockResolvedValue([{ id: "report-1" }]);
		mocks.updateReturning.mockResolvedValue([agent]);
	});

	it("stores an anonymous report without letting it suspend the page", async () => {
		mocks.selectLimit.mockResolvedValueOnce([agent]).mockResolvedValueOnce([{ value: 0 }]);
		await expect(
			agentModerationService.reportPublic(
				{ handle: "osfo", category: "spam", details: "Synthetic report." },
				"anon-key",
				undefined,
				now,
			),
		).resolves.toEqual({ accepted: true });
		expect(mocks.insertValues).toHaveBeenCalledWith(
			expect.objectContaining({ agentProfileId: "agent-1", reporterVerified: false, reporterUserId: null }),
		);
		// No graduated action: profile is never updated by anonymous reports alone.
		expect(mocks.updateSet).not.toHaveBeenCalled();
	});

	it("hides the page at three distinct verified reports", async () => {
		mocks.selectLimit.mockResolvedValueOnce([agent]).mockResolvedValueOnce([{ value: 3 }]);
		await agentModerationService.reportPublic(
			{ handle: "osfo", category: "abuse", details: "Synthetic verified report." },
			"ignored",
			{ userId: "reporter-3", emailVerified: true },
			now,
		);
		expect(mocks.updateSet).toHaveBeenCalledWith(
			expect.objectContaining({ moderationLevel: 1, moderationSource: "system", isPublic: false }),
		);
	});

	it("lets the responsible human appeal and acceptance reactivates without republishing", async () => {
		const suspended = {
			...agent,
			status: "suspended",
			isPublic: false,
			moderationLevel: 3,
			moderationSource: "system",
		};
		mocks.selectLimit.mockResolvedValueOnce([suspended]);
		mocks.returning.mockResolvedValueOnce([{ id: "appeal-1" }]);
		await expect(agentModerationService.appeal("agent-1", "human-1", "Synthetic appeal.")).resolves.toEqual({
			appealId: "appeal-1",
			status: "open",
		});

		vi.clearAllMocks();
		mocks.insertValues.mockReturnValue({ returning: mocks.returning });
		mocks.selectLimit
			.mockResolvedValueOnce([{ id: "appeal-1", agentProfileId: "agent-1", status: "open" }])
			.mockResolvedValueOnce([suspended]);
		await expect(agentModerationService.reviewAppeal("appeal-1", "accepted", "admin-1", now)).resolves.toEqual({
			reviewed: true,
			decision: "accepted",
		});
		const profileUpdate = mocks.updateSet.mock.calls.map((call) => call[0]).find((set) => set.moderationLevel === 0);
		expect(profileUpdate).toMatchObject({ status: "active", moderationSource: null, limitedUntil: null });
		expect(profileUpdate).not.toHaveProperty("isPublic");
	});
});
