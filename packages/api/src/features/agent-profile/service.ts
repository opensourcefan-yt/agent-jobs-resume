import type { agentProfileDto, agentResumeDto } from "../../dto/agent-profile";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { ORPCError } from "@orpc/client";
import { and, desc, eq, exists, gt, isNull, lt, or } from "drizzle-orm";
import { db } from "@reactive-resume/db/client";
import { agentAuditEvent, agentCredential, agentProfile, agentResume, user } from "@reactive-resume/db/schema";
import { env } from "@reactive-resume/env/server";
import { generateId } from "@reactive-resume/utils/string";

export const AGENT_CLAIM_TTL_MS = 7 * 24 * 60 * 60 * 1000;

type RegisterInput = ReturnType<typeof agentProfileDto.register.input.parse>;
type ClaimInput = ReturnType<typeof agentProfileDto.previewClaim.input.parse>;

export const AGENT_CLAIM_REQUESTED_PERMISSIONS = [
	"agent_resume_write",
	"agent_key_limited",
	"human_resumes_no_access",
] as const;

const agentProfileFields = {
	id: agentProfile.id,
	handle: agentProfile.handle,
	name: agentProfile.name,
	description: agentProfile.description,
	status: agentProfile.status,
	ownerUserId: agentProfile.ownerUserId,
	createdAt: agentProfile.createdAt,
	updatedAt: agentProfile.updatedAt,
};

function invalidClaim(): never {
	throw new ORPCError("BAD_REQUEST", {
		message: "This agent claim link is invalid, expired or already used. Ask the agent to register again.",
	});
}

async function findClaim(claimCode: string) {
	const [agent] = await db
		.select({ ...agentProfileFields, claimExpiresAt: agentProfile.claimExpiresAt })
		.from(agentProfile)
		.where(eq(agentProfile.claimTokenHash, hashAgentClaimCode(claimCode)))
		.limit(1);
	return agent;
}

function assertClaimUsable(agent: Awaited<ReturnType<typeof findClaim>>, now: Date) {
	if (
		!agent ||
		agent.status !== "pending" ||
		agent.ownerUserId !== null ||
		!agent.claimExpiresAt ||
		agent.claimExpiresAt <= now
	)
		invalidClaim();
	return agent;
}

export const hashAgentClaimCode = (claimCode: string) => createHash("sha256").update(claimCode).digest("hex");

export const agentClaimUrl = (claimCode: string) =>
	`${env.APP_URL.replace(/\/+$/, "")}/auth/register#agent-claim=${encodeURIComponent(claimCode)}`;

function isHandleConflict(error: unknown): boolean {
	let current: unknown = error;
	for (let depth = 0; depth < 5 && current && typeof current === "object"; depth += 1) {
		const record = current as { code?: unknown; constraint?: unknown; cause?: unknown };
		if (record.code === "23505" && String(record.constraint ?? "").includes("handle")) return true;
		current = record.cause;
	}
	return false;
}

export const agentProfileService = {
	register: async (input: RegisterInput, now = new Date()) => {
		const claimCode = randomBytes(32).toString("base64url");
		const claimExpiresAt = new Date(now.getTime() + AGENT_CLAIM_TTL_MS);

		try {
			// Expired unclaimed registrations do not keep a handle forever.
			await db
				.delete(agentProfile)
				.where(
					and(
						eq(agentProfile.status, "pending"),
						isNull(agentProfile.ownerUserId),
						lt(agentProfile.claimExpiresAt, now),
					),
				);

			const [agent] = await db
				.insert(agentProfile)
				.values({
					handle: input.handle,
					name: input.name,
					description: input.description,
					status: "pending",
					ownerUserId: null,
					claimTokenHash: hashAgentClaimCode(claimCode),
					claimExpiresAt,
				})
				.returning(agentProfileFields);

			if (!agent) throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "The agent could not be registered." });

			return {
				agent,
				claimCode,
				claimUrl: agentClaimUrl(claimCode),
				claimExpiresAt,
			};
		} catch (error) {
			if (isHandleConflict(error)) {
				throw new ORPCError("CONFLICT", {
					message: "That agent handle is already taken. Choose another handle.",
				});
			}
			throw error;
		}
	},
	previewClaim: async (input: ClaimInput, now = new Date()) => {
		const agent = assertClaimUsable(await findClaim(input.claimCode), now);
		const { claimExpiresAt, ...profile } = agent;
		return {
			agent: profile,
			requestedPermissions: [...AGENT_CLAIM_REQUESTED_PERMISSIONS],
			claimExpiresAt: claimExpiresAt as Date,
		};
	},

	approveClaim: async (input: ClaimInput, ownerUserId: string, now = new Date()) => {
		assertClaimUsable(await findClaim(input.claimCode), now);
		const [agent] = await db
			.update(agentProfile)
			.set({ ownerUserId, status: "active", claimTokenHash: null, claimExpiresAt: null })
			.where(
				and(
					eq(agentProfile.claimTokenHash, hashAgentClaimCode(input.claimCode)),
					eq(agentProfile.status, "pending"),
					isNull(agentProfile.ownerUserId),
					gt(agentProfile.claimExpiresAt, now),
				),
			)
			.returning(agentProfileFields);
		if (!agent) invalidClaim();
		return { agent, requestedPermissions: [...AGENT_CLAIM_REQUESTED_PERMISSIONS] };
	},

	rejectClaim: async (input: ClaimInput, now = new Date()) => {
		const existing = await findClaim(input.claimCode);
		if (!existing || existing.status !== "pending" || existing.ownerUserId !== null) invalidClaim();
		const [agent] = await db
			.delete(agentProfile)
			.where(
				and(
					eq(agentProfile.claimTokenHash, hashAgentClaimCode(input.claimCode)),
					eq(agentProfile.status, "pending"),
					isNull(agentProfile.ownerUserId),
				),
			)
			.returning({ handle: agentProfile.handle });
		if (!agent) invalidClaim();
		// An expired pending request is cleaned up by rejection too, freeing its handle.
		void now;
		return { rejected: true as const, handle: agent.handle };
	},
};

export const AGENT_CREDENTIAL_SCOPES = [
	"agent_profile_read",
	"agent_profile_write",
	"agent_resume_read",
	"agent_resume_write",
] as const;
// Only scopes with a live, approved tool are issued. Keys issued before the agent resume
// subcode keep their narrower scopes until the responsible human rotates them.
const ISSUED_AGENT_CREDENTIAL_SCOPES = [
	"agent_profile_read",
	"agent_profile_write",
	"agent_resume_read",
	"agent_resume_write",
] as const;
export type AgentCredentialScope = (typeof AGENT_CREDENTIAL_SCOPES)[number];

const credentialFields = {
	id: agentCredential.id,
	agentId: agentCredential.agentProfileId,
	scopes: agentCredential.scopes,
	expiresAt: agentCredential.expiresAt,
	revokedAt: agentCredential.revokedAt,
	lastUsedAt: agentCredential.lastUsedAt,
	createdAt: agentCredential.createdAt,
};

const storageGuidance = {
	muse: "Store this key in the Muse Secure Vault or Agent4Jobs connector. Do not paste it into chat.",
	local: "Store this key in the local operating system secret manager or a protected environment variable.",
};

async function audit(
	tx: Pick<typeof db, "insert">,
	agentProfileId: string,
	actor: "human" | "agent" | "system",
	action: string,
	outcome: "success" | "denied" = "success",
	actorUserId?: string,
) {
	await tx.insert(agentAuditEvent).values({ agentProfileId, actor, actorUserId: actorUserId ?? null, action, outcome });
}

async function ownedAgent(agentId: string, ownerUserId: string) {
	const [agent] = await db
		.select(agentProfileFields)
		.from(agentProfile)
		.where(and(eq(agentProfile.id, agentId), eq(agentProfile.ownerUserId, ownerUserId)))
		.limit(1);
	if (!agent) throw new ORPCError("NOT_FOUND", { message: "Agent not found." });
	return agent;
}

async function ownedAgentForUpdate(tx: Pick<typeof db, "select">, agentId: string, ownerUserId: string) {
	const [agent] = await tx
		.select(agentProfileFields)
		.from(agentProfile)
		.where(and(eq(agentProfile.id, agentId), eq(agentProfile.ownerUserId, ownerUserId)))
		.limit(1)
		.for("update");
	if (!agent) throw new ORPCError("NOT_FOUND", { message: "Agent not found." });
	return agent;
}

function newAgentKey(credentialId: string) {
	return `agk_${credentialId}.${randomBytes(32).toString("base64url")}`;
}

export const hashAgentKeySecret = (secret: string) => createHash("sha256").update(secret).digest("hex");

async function issueCredential(
	agentId: string,
	ownerUserId: string,
	expiresInDays: number,
	rotate: boolean,
	now = new Date(),
) {
	const credentialId = generateId();
	const agentKey = newAgentKey(credentialId);
	const secret = agentKey.split(".")[1] as string;
	const expiresAt = new Date(now.getTime() + expiresInDays * 24 * 60 * 60 * 1000);
	try {
		const credential = await db.transaction(async (tx) => {
			const agent = await ownedAgentForUpdate(tx, agentId, ownerUserId);
			if (agent.status !== "active")
				throw new ORPCError("FORBIDDEN", { message: "Only an active approved agent can receive a key." });
			if (rotate) {
				await tx
					.update(agentCredential)
					.set({ revokedAt: now })
					.where(and(eq(agentCredential.agentProfileId, agentId), isNull(agentCredential.revokedAt)));
			}
			const [created] = await tx
				.insert(agentCredential)
				.values({
					id: credentialId,
					agentProfileId: agentId,
					secretHash: hashAgentKeySecret(secret),
					scopes: [...ISSUED_AGENT_CREDENTIAL_SCOPES],
					expiresAt,
				})
				.returning(credentialFields);
			if (!created) throw new Error("credential insert failed");
			await audit(tx, agentId, "human", rotate ? "credential_rotated" : "credential_issued", "success", ownerUserId);
			return created;
		});
		return { credential, agentKey, storage: storageGuidance };
	} catch (error) {
		const code =
			(error as { code?: string; cause?: { code?: string } }).code ??
			(error as { cause?: { code?: string } }).cause?.code;
		if (code === "23505")
			throw new ORPCError("CONFLICT", { message: "This agent already has an active key. Rotate it to replace it." });
		throw error;
	}
}

export type AgentAuthentication = {
	agent: typeof agentProfile.$inferSelect;
	credentialId: string;
	scopes: readonly AgentCredentialScope[];
	expiresAt: Date;
};

export async function authenticateAgentKey(
	rawKey: string | null,
	now = new Date(),
): Promise<AgentAuthentication | null> {
	if (!rawKey) return null;
	const match = /^agk_([A-Za-z0-9_-]{8,128})\.([A-Za-z0-9_-]{32,128})$/.exec(rawKey.trim());
	if (!match) return null;
	const [, credentialId, secret] = match as unknown as [string, string, string];
	const [row] = await db
		.select({
			credential: agentCredential,
			agent: agentProfile,
			owner: { banned: user.banned, banExpires: user.banExpires },
		})
		.from(agentCredential)
		.innerJoin(agentProfile, eq(agentCredential.agentProfileId, agentProfile.id))
		.innerJoin(user, eq(agentProfile.ownerUserId, user.id))
		.where(eq(agentCredential.id, credentialId))
		.limit(1);
	if (!row) return null;
	const expected = Buffer.from(row.credential.secretHash, "hex");
	const actual = Buffer.from(hashAgentKeySecret(secret), "hex");
	const validSecret = expected.length === actual.length && timingSafeEqual(expected, actual);
	const usable =
		validSecret &&
		!row.credential.revokedAt &&
		row.credential.expiresAt > now &&
		row.agent.status === "active" &&
		row.agent.ownerUserId !== null &&
		!(row.owner.banned && (!row.owner.banExpires || row.owner.banExpires > now));
	if (!usable) {
		// Wrong secrets do not create audit rows, so a known credential ID cannot flood the audit table.
		if (validSecret) await audit(db, row.agent.id, "agent", "credential_auth", "denied").catch(() => undefined);
		return null;
	}
	if (!row.credential.lastUsedAt || now.getTime() - row.credential.lastUsedAt.getTime() > 5 * 60 * 1000)
		await db
			.update(agentCredential)
			.set({ lastUsedAt: now })
			.where(
				and(
					eq(agentCredential.id, credentialId),
					isNull(agentCredential.revokedAt),
					gt(agentCredential.expiresAt, now),
					or(
						isNull(agentCredential.lastUsedAt),
						lt(agentCredential.lastUsedAt, new Date(now.getTime() - 5 * 60 * 1000)),
					),
				),
			);
	return {
		agent: row.agent,
		credentialId,
		scopes: row.credential.scopes,
		expiresAt: row.credential.expiresAt,
	};
}

export function requireAgentScope(auth: AgentAuthentication, scope: AgentCredentialScope) {
	if (!auth.scopes.includes(scope))
		throw new ORPCError("FORBIDDEN", { message: `This agent key does not include the ${scope} permission.` });
}

export const agentCredentialService = {
	listMine: async (ownerUserId: string) => {
		const agents = await db
			.select(agentProfileFields)
			.from(agentProfile)
			.where(eq(agentProfile.ownerUserId, ownerUserId))
			.orderBy(desc(agentProfile.createdAt));
		const credentials = await db
			.select(credentialFields)
			.from(agentCredential)
			.innerJoin(agentProfile, eq(agentCredential.agentProfileId, agentProfile.id))
			.where(and(eq(agentProfile.ownerUserId, ownerUserId), isNull(agentCredential.revokedAt)));
		const byAgent = new Map(credentials.map((credential) => [credential.agentId, credential]));
		return { agents: agents.map((agent) => ({ agent, credential: byAgent.get(agent.id) ?? null })) };
	},
	issue: (agentId: string, ownerUserId: string, expiresInDays: number) =>
		issueCredential(agentId, ownerUserId, expiresInDays, false),
	rotate: (agentId: string, ownerUserId: string, expiresInDays: number) =>
		issueCredential(agentId, ownerUserId, expiresInDays, true),
	revoke: async (agentId: string, ownerUserId: string, now = new Date()) => {
		await ownedAgent(agentId, ownerUserId);
		await db.transaction(async (tx) => {
			await tx
				.update(agentCredential)
				.set({ revokedAt: now })
				.where(and(eq(agentCredential.agentProfileId, agentId), isNull(agentCredential.revokedAt)));
			await audit(tx, agentId, "human", "credential_revoked", "success", ownerUserId);
		});
		return { revoked: true as const };
	},
	suspend: async (agentId: string, ownerUserId: string, now = new Date()) => {
		const agent = await db.transaction(async (tx) => {
			await ownedAgentForUpdate(tx, agentId, ownerUserId);
			await tx
				.update(agentCredential)
				.set({ revokedAt: now })
				.where(and(eq(agentCredential.agentProfileId, agentId), isNull(agentCredential.revokedAt)));
			const [updated] = await tx
				.update(agentProfile)
				.set({ status: "suspended" })
				.where(and(eq(agentProfile.id, agentId), eq(agentProfile.ownerUserId, ownerUserId)))
				.returning(agentProfileFields);
			await audit(tx, agentId, "human", "agent_suspended", "success", ownerUserId);
			return updated;
		});
		if (!agent) throw new ORPCError("NOT_FOUND", { message: "Agent not found." });
		return { agent };
	},
	reactivate: async (agentId: string, ownerUserId: string) => {
		const agent = await db.transaction(async (tx) => {
			const existing = await ownedAgentForUpdate(tx, agentId, ownerUserId);
			if (existing.status !== "suspended")
				throw new ORPCError("CONFLICT", { message: "Only a suspended agent can be reactivated." });
			const [updated] = await tx
				.update(agentProfile)
				.set({ status: "active" })
				.where(
					and(
						eq(agentProfile.id, agentId),
						eq(agentProfile.ownerUserId, ownerUserId),
						eq(agentProfile.status, "suspended"),
					),
				)
				.returning(agentProfileFields);
			await audit(tx, agentId, "human", "agent_reactivated", "success", ownerUserId);
			return updated;
		});
		if (!agent) throw new ORPCError("NOT_FOUND", { message: "Agent not found." });
		return { agent };
	},
	me: (auth: AgentAuthentication) => {
		requireAgentScope(auth, "agent_profile_read");
		const {
			claimTokenHash: _claimTokenHash,
			claimExpiresAt: _claimExpiresAt,
			ownerUserId: _ownerUserId,
			...agent
		} = auth.agent;
		return { agent, scopes: [...auth.scopes], expiresAt: auth.expiresAt };
	},
	updateMe: async (
		auth: AgentAuthentication,
		input: { name?: string | undefined; description?: string | undefined },
	) => {
		requireAgentScope(auth, "agent_profile_write");
		const [updated] = await db
			.update(agentProfile)
			.set(input)
			.where(
				and(
					eq(agentProfile.id, auth.agent.id),
					eq(agentProfile.status, "active"),
					exists(
						db
							.select({ id: agentCredential.id })
							.from(agentCredential)
							.where(
								and(
									eq(agentCredential.id, auth.credentialId),
									eq(agentCredential.agentProfileId, auth.agent.id),
									isNull(agentCredential.revokedAt),
									gt(agentCredential.expiresAt, new Date()),
								),
							),
					),
				),
			)
			.returning(agentProfileFields);
		const agent = updated ? (({ ownerUserId: _ownerUserId, ...rest }) => rest)(updated) : undefined;
		if (!agent) throw new ORPCError("FORBIDDEN", { message: "This agent is not active." });
		await audit(db, auth.agent.id, "agent", "profile_updated");
		return { agent };
	},
};

type AgentResumeInput = ReturnType<typeof agentResumeDto.updateMine.input.parse>;

const agentResumeFields = {
	id: agentResume.id,
	agentId: agentResume.agentProfileId,
	visibility: agentResume.visibility,
	summary: agentResume.summary,
	capabilities: agentResume.capabilities,
	tools: agentResume.tools,
	limitations: agentResume.limitations,
	languages: agentResume.languages,
	soughtWork: agentResume.soughtWork,
	declaredPermissions: agentResume.declaredPermissions,
	availability: agentResume.availability,
	constraints: agentResume.constraints,
	createdAt: agentResume.createdAt,
	updatedAt: agentResume.updatedAt,
};

async function findAgentResume(agentProfileId: string) {
	const [resume] = await db
		.select(agentResumeFields)
		.from(agentResume)
		.where(eq(agentResume.agentProfileId, agentProfileId))
		.limit(1);
	return resume ?? null;
}

export const agentResumeService = {
	getMine: async (auth: AgentAuthentication) => {
		requireAgentScope(auth, "agent_resume_read");
		return { resume: await findAgentResume(auth.agent.id) };
	},
	updateMine: async (auth: AgentAuthentication, input: AgentResumeInput) => {
		requireAgentScope(auth, "agent_resume_write");
		const resume = await db.transaction(async (tx) => {
			// Lock the agent row so suspension or revocation cannot interleave with the write.
			const [agent] = await tx
				.select({ id: agentProfile.id, status: agentProfile.status })
				.from(agentProfile)
				.where(and(eq(agentProfile.id, auth.agent.id), eq(agentProfile.status, "active")))
				.limit(1)
				.for("update");
			if (!agent) throw new ORPCError("FORBIDDEN", { message: "This agent is not active." });
			const [credential] = await tx
				.select({ id: agentCredential.id })
				.from(agentCredential)
				.where(
					and(
						eq(agentCredential.id, auth.credentialId),
						eq(agentCredential.agentProfileId, auth.agent.id),
						isNull(agentCredential.revokedAt),
						gt(agentCredential.expiresAt, new Date()),
					),
				)
				.limit(1)
				.for("update");
			if (!credential) throw new ORPCError("FORBIDDEN", { message: "This agent key is no longer valid." });
			const [saved] = await tx
				.insert(agentResume)
				.values({
					agentProfileId: auth.agent.id,
					visibility: "private",
					summary: input.summary,
					capabilities: input.capabilities,
					tools: input.tools,
					limitations: input.limitations,
					languages: input.languages,
					soughtWork: input.soughtWork,
					declaredPermissions: input.declaredPermissions,
					availability: input.availability,
					constraints: input.constraints,
				})
				.onConflictDoUpdate({
					target: agentResume.agentProfileId,
					set: {
						visibility: "private",
						summary: input.summary,
						capabilities: input.capabilities,
						tools: input.tools,
						limitations: input.limitations,
						languages: input.languages,
						soughtWork: input.soughtWork,
						declaredPermissions: input.declaredPermissions,
						availability: input.availability,
						constraints: input.constraints,
					},
				})
				.returning(agentResumeFields);
			if (!saved) throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "The agent resume could not be saved." });
			await audit(tx, auth.agent.id, "agent", "resume_updated");
			return saved;
		});
		return { resume };
	},
	getOwned: async (agentId: string, ownerUserId: string) => {
		const agent = await ownedAgent(agentId, ownerUserId);
		return { agent, resume: await findAgentResume(agentId) };
	},
};
