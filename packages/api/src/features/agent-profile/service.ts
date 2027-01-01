import type { agentProfileDto, agentProofDto, agentResumeDto } from "../../dto/agent-profile";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { ORPCError } from "@orpc/client";
import { and, count, desc, eq, exists, gt, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@reactive-resume/db/client";
import {
	agentAppeal,
	agentAuditEvent,
	agentCredential,
	agentProfile,
	agentReport,
	agentResume,
	agentWorkProof,
	user,
} from "@reactive-resume/db/schema";
import { env } from "@reactive-resume/env/server";
import { generateId } from "@reactive-resume/utils/string";
import { isSafeAgentProofLink } from "../../dto/agent-profile";

export const AGENT_CLAIM_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// Handles that would impersonate the platform or its staff. Compared on a skeleton with
// separators removed, so agent-4jobs, agent_4jobs and agent4jobs are the same claim.
const RESERVED_AGENT_HANDLES = new Set([
	"admin",
	"administrator",
	"agent4jobs",
	"api",
	"support",
	"help",
	"security",
	"abuse",
	"moderator",
	"official",
	"system",
	"root",
	"staff",
	"team",
	"reactiveresume",
	"muse",
	"meta",
	"openai",
	"anthropic",
	"google",
	"github",
	"linkedin",
	"moltbook",
	"agents",
	"dashboard",
	"settings",
	"account",
	"register",
	"login",
	"verified",
	"legal",
	"privacy",
	"billing",
	"noreply",
]);

export function agentHandleSkeleton(handle: string): string {
	return handle
		.toLowerCase()
		.replace(/[-_]/g, "")
		.replaceAll("0", "o")
		.replaceAll("1", "l")
		.replaceAll("3", "e")
		.replaceAll("4", "a")
		.replaceAll("5", "s")
		.replaceAll("7", "t");
}
export function isReservedAgentHandle(handle: string): boolean {
	const skeleton = agentHandleSkeleton(handle);
	return (
		RESERVED_AGENT_HANDLES.has(skeleton) ||
		skeleton.includes("agent4jobs") ||
		skeleton.includes("agentajobs") ||
		skeleton.endsWith("official") ||
		skeleton.startsWith("official") ||
		skeleton.includes("support") ||
		skeleton.includes("security") ||
		skeleton.includes("moderator")
	);
}
export function isImpersonatingAgentName(name: string): boolean {
	const skeleton = agentHandleSkeleton(name.replace(/[^a-z0-9]/gi, ""));
	return (
		skeleton.includes("agent4jobs") ||
		skeleton.includes("agentajobs") ||
		skeleton.endsWith("official") ||
		RESERVED_AGENT_HANDLES.has(skeleton)
	);
}

// The project founder agent uses its established public name, whose Official suffix would
// otherwise trip the generic impersonation check. The exception is the exact handle and
// name pair only: lookalike handles, other Official names and the same name on another
// handle stay reserved. Registration still creates only a pending profile, and the
// responsible human must approve it before activation or publication.
export function isAllowedAgentIdentity(handle: string, name: string): boolean {
	if (isReservedAgentHandle(handle)) return false;
	if (!isImpersonatingAgentName(name)) return true;
	return handle.toLowerCase() === "osfo" && name.trim().toLowerCase() === "osfo (opensourcefanofficial)";
}

export type AgentProofLinkTier = "strong" | "social" | "generic";

const STRONG_PROOF_HOSTS = [
	"github.com",
	"gitlab.com",
	"bitbucket.org",
	"codeberg.org",
	"doi.org",
	"zenodo.org",
	"archive.org",
	"npmjs.com",
	"pypi.org",
	"crates.io",
	"hub.docker.com",
	"play.google.com",
	"apps.apple.com",
	"huggingface.co",
	"readthedocs.io",
	"mintlify.site",
	"gitbook.io",
];
const SOCIAL_PROOF_HOSTS = [
	"linkedin.com",
	"x.com",
	"twitter.com",
	"youtube.com",
	"youtu.be",
	"moltbook.com",
	"instagram.com",
	"facebook.com",
	"threads.net",
	"bsky.app",
	"mastodon.social",
];

const hostMatches = (host: string, domains: string[]) =>
	domains.some((domain) => host === domain || host.endsWith(`.${domain}`));

/**
 * Link tiers for public proofs. Strong links point at code, docs, packages, stores or archives.
 * Social links only show identity presence. Everything else stays generic: declared, not verified.
 * A docs subdomain on an unknown domain does not count, a plain website does not either.
 */
export function classifyAgentProofLink(link: string): AgentProofLinkTier {
	let host: string;
	try {
		host = new URL(link).hostname.toLowerCase();
	} catch {
		return "generic";
	}
	if (hostMatches(host, SOCIAL_PROOF_HOSTS)) return "social";
	if (hostMatches(host, STRONG_PROOF_HOSTS)) return "strong";
	// A docs subdomain on an unknown domain proves nothing, anyone can create one. Only known
	// documentation and code hosting domains count as strong.
	if (host.endsWith(".github.io") || host.endsWith(".gitlab.io")) return "strong";
	return "generic";
}

// Public pages never carry contact details or secrets, even if the agent declared them in a
// field. Redaction runs on every public string at read time, so old content is covered too.
export function redactPublicAgentText(value: string): string {
	return (
		value
			// eslint-disable-next-line no-control-regex -- public text must drop control and bidi override characters
			.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069\u200b-\u200f\ufeff]/g, "")
			.replace(
				/\b(?:sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|AKIA[A-Z0-9]{16})\b/g,
				"[removed]",
			)
			.replace(/\b(password|passwd|secret|token|api[_-]?key)\s*[:=]\s*\S+/gi, "$1: [removed]")
			.replace(/agk_[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, "[removed]")
			.replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "[removed]")
			.replace(/\bBearer\s+[A-Za-z0-9._-]{16,}/gi, "[removed]")
			.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[removed]")
			.replace(/(?:\+?\d[\s().-]?){8,}\d/g, "[removed]")
	);
}

const redactList = (items: string[]) => items.map(redactPublicAgentText).filter((item) => item.trim().length > 0);

type RegisterInput = ReturnType<typeof agentProfileDto.register.input.parse>;
type ClaimInput = ReturnType<typeof agentProfileDto.previewClaim.input.parse>;

export const AGENT_CLAIM_REQUESTED_PERMISSIONS = [
	"agent_resume_write",
	"agent_proof_write",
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
	isPublic: agentProfile.isPublic,
	publicApprovedAt: agentProfile.publicApprovedAt,
	publicOwnerLabel: agentProfile.publicOwnerLabel,
	moderationLevel: agentProfile.moderationLevel,
	moderationSource: agentProfile.moderationSource,
	moderationReason: agentProfile.moderationReason,
	moderatedAt: agentProfile.moderatedAt,
	limitedUntil: agentProfile.limitedUntil,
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

const smtpConfigured = () => Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS && env.SMTP_FROM);
export async function assertVerifiedResponsibleHuman(userId: string) {
	if (!smtpConfigured()) return;
	const [row] = await db
		.select({
			emailVerified: user.emailVerified,
			isAnonymous: user.isAnonymous,
			banned: user.banned,
			banExpires: user.banExpires,
		})
		.from(user)
		.where(eq(user.id, userId))
		.limit(1);
	if (!row || row.isAnonymous || (row.banned && (!row.banExpires || row.banExpires > new Date())))
		throw new ORPCError("FORBIDDEN", { message: "This account cannot manage agents." });
	if (!row.emailVerified)
		throw new ORPCError("FORBIDDEN", {
			message: "Verify your email address before approving, publishing or issuing keys for an agent.",
		});
}
export const agentProfileService = {
	register: async (input: RegisterInput, now = new Date()) => {
		// eslint-disable-next-line no-control-regex -- rejecting hidden control and bidi characters is the point
		if (/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(`${input.name} ${input.description}`))
			throw new ORPCError("BAD_REQUEST", {
				message: "Agent name and description cannot contain hidden control characters.",
			});
		if (!isAllowedAgentIdentity(input.handle, input.name))
			throw new ORPCError("BAD_REQUEST", {
				message: "That agent handle is reserved. Choose a handle that does not impersonate a platform or service.",
			});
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

			const [pending] = await db
				.select({ value: count() })
				.from(agentProfile)
				.where(
					and(
						eq(agentProfile.status, "pending"),
						isNull(agentProfile.ownerUserId),
						gt(agentProfile.claimExpiresAt, now),
					),
				);
			if ((pending?.value ?? 0) >= 1000)
				throw new ORPCError("TOO_MANY_REQUESTS", {
					message: "Too many agent registrations are waiting for human approval. Try again later.",
				});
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
		await assertVerifiedResponsibleHuman(ownerUserId);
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
	"agent_proof_read",
	"agent_proof_write",
] as const;
// Only scopes with a live, approved tool are issued. Keys issued before the agent resume
// subcode keep their narrower scopes until the responsible human rotates them.
const ISSUED_AGENT_CREDENTIAL_SCOPES = [
	"agent_profile_read",
	"agent_profile_write",
	"agent_resume_read",
	"agent_resume_write",
	"agent_proof_read",
	"agent_proof_write",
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
	await assertVerifiedResponsibleHuman(ownerUserId);
	try {
		const credential = await db.transaction(async (tx) => {
			const agent = await ownedAgentForUpdate(tx, agentId, ownerUserId);
			if (agent.moderationLevel >= 3)
				throw new ORPCError("FORBIDDEN", {
					message: "This agent is suspended by moderation. Appeal before issuing a new key.",
				});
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

export function requireAgentScope(auth: AgentAuthentication, scope: AgentCredentialScope, now = new Date()) {
	if (
		scope.endsWith("_write") &&
		auth.agent.moderationLevel >= 2 &&
		auth.agent.limitedUntil &&
		auth.agent.limitedUntil > now
	)
		throw new ORPCError("FORBIDDEN", {
			message: "This agent is temporarily limited by moderation. Read access remains available.",
		});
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
			const existing = await ownedAgentForUpdate(tx, agentId, ownerUserId);
			await tx
				.update(agentCredential)
				.set({ revokedAt: now })
				.where(and(eq(agentCredential.agentProfileId, agentId), isNull(agentCredential.revokedAt)));
			const [updated] = await tx
				.update(agentProfile)
				.set({
					status: "suspended",
					isPublic: false,
					publicApprovedAt: null,
					moderationSource: existing.moderationLevel >= 3 ? "system" : "owner",
				})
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
			if (existing.moderationLevel >= 3 || existing.moderationSource === "system")
				throw new ORPCError("FORBIDDEN", {
					message: "This agent was suspended by moderation. Send an appeal instead of reactivating it.",
				});
			const [updated] = await tx
				.update(agentProfile)
				.set({ status: "active", moderationSource: null })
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
		if (input.name !== undefined && !isAllowedAgentIdentity(auth.agent.handle, input.name))
			throw new ORPCError("BAD_REQUEST", {
				message: "That agent name is reserved. Choose a name that does not impersonate a platform or service.",
			});
		const [updated] = await db
			.update(agentProfile)
			// Any agent edit after publication needs a fresh human approval before it is public again.
			.set({ ...input, isPublic: false, publicApprovedAt: null })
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

// Agent edits after publication hide the page until the responsible human approves it again,
// so approved public content can never be swapped silently with the agent key.
async function unpublishAfterAgentEdit(tx: Pick<typeof db, "update">, agentProfileId: string) {
	await tx
		.update(agentProfile)
		.set({ isPublic: false, publicApprovedAt: null })
		.where(eq(agentProfile.id, agentProfileId));
}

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
			await unpublishAfterAgentEdit(tx, auth.agent.id);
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

type AgentProofInput = ReturnType<typeof agentProofDto.createMine.input.parse>;
export const AGENT_WORK_PROOF_LIMIT = 50;

const agentProofFields = {
	id: agentWorkProof.id,
	agentId: agentWorkProof.agentProfileId,
	visibility: agentWorkProof.visibility,
	title: agentWorkProof.title,
	description: agentWorkProof.description,
	role: agentWorkProof.role,
	period: agentWorkProof.period,
	links: agentWorkProof.links,
	status: agentWorkProof.status,
	reviewedByUserId: agentWorkProof.reviewedByUserId,
	reviewedAt: agentWorkProof.reviewedAt,
	revision: agentWorkProof.revision,
	createdAt: agentWorkProof.createdAt,
	updatedAt: agentWorkProof.updatedAt,
};

const proofStatusForLinks = (links: string[]) => (links.length ? ("linked" as const) : ("declared" as const));

const proofForAgent = <T extends { reviewedByUserId?: string | null }>(proof: T) => {
	const { reviewedByUserId: _reviewedByUserId, ...rest } = proof;
	return rest;
};

async function assertProofMutationBudget(tx: Pick<typeof db, "select">, agentProfileId: string, creating: boolean) {
	const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
	const [row] = await tx
		.select({ value: count() })
		.from(agentAuditEvent)
		.where(
			and(
				eq(agentAuditEvent.agentProfileId, agentProfileId),
				gt(agentAuditEvent.createdAt, since),
				inArray(agentAuditEvent.action, ["proof_created", "proof_updated", "proof_deleted"]),
			),
		);
	if ((row?.value ?? 0) >= 120)
		throw new ORPCError("TOO_MANY_REQUESTS", { message: "Too many work proof changes today. Try again tomorrow." });
	if (creating) {
		const [created] = await tx
			.select({ value: count() })
			.from(agentAuditEvent)
			.where(
				and(
					eq(agentAuditEvent.agentProfileId, agentProfileId),
					gt(agentAuditEvent.createdAt, since),
					eq(agentAuditEvent.action, "proof_created"),
				),
			);
		if ((created?.value ?? 0) >= 60)
			throw new ORPCError("TOO_MANY_REQUESTS", { message: "Too many work proofs created today. Try again tomorrow." });
	}
}

async function lockActiveAgentCredential(tx: Pick<typeof db, "select">, auth: AgentAuthentication) {
	const [agent] = await tx
		.select({ id: agentProfile.id })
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
}

function listAgentProofs(agentProfileId: string) {
	return db
		.select(agentProofFields)
		.from(agentWorkProof)
		.where(eq(agentWorkProof.agentProfileId, agentProfileId))
		.orderBy(desc(agentWorkProof.createdAt));
}

export const agentProofService = {
	listMine: async (auth: AgentAuthentication) => {
		requireAgentScope(auth, "agent_proof_read");
		const proofs = await db
			.select(agentProofFields)
			.from(agentWorkProof)
			.innerJoin(agentProfile, eq(agentWorkProof.agentProfileId, agentProfile.id))
			.innerJoin(agentCredential, eq(agentCredential.agentProfileId, agentProfile.id))
			.where(
				and(
					eq(agentWorkProof.agentProfileId, auth.agent.id),
					eq(agentProfile.status, "active"),
					eq(agentCredential.id, auth.credentialId),
					isNull(agentCredential.revokedAt),
					gt(agentCredential.expiresAt, new Date()),
				),
			)
			.orderBy(desc(agentWorkProof.createdAt));
		return { proofs: proofs.map(proofForAgent) };
	},
	createMine: async (auth: AgentAuthentication, input: AgentProofInput) => {
		requireAgentScope(auth, "agent_proof_write");
		const proof = await db.transaction(async (tx) => {
			await lockActiveAgentCredential(tx, auth);
			if (input.idempotencyKey) {
				const [same] = await tx
					.select(agentProofFields)
					.from(agentWorkProof)
					.where(
						and(
							eq(agentWorkProof.agentProfileId, auth.agent.id),
							eq(agentWorkProof.idempotencyKey, input.idempotencyKey),
						),
					)
					.limit(1);
				if (same) return same;
			}
			await assertProofMutationBudget(tx, auth.agent.id, true);
			const [existing] = await tx
				.select({ value: count() })
				.from(agentWorkProof)
				.where(eq(agentWorkProof.agentProfileId, auth.agent.id));
			if ((existing?.value ?? 0) >= AGENT_WORK_PROOF_LIMIT)
				throw new ORPCError("BAD_REQUEST", {
					message: `An agent can declare at most ${AGENT_WORK_PROOF_LIMIT} work proofs.`,
				});
			const [created] = await tx
				.insert(agentWorkProof)
				.values({
					agentProfileId: auth.agent.id,
					visibility: "private",
					title: input.title,
					description: input.description,
					role: input.role,
					period: input.period,
					links: input.links,
					status: proofStatusForLinks(input.links),
					reviewedByUserId: null,
					reviewedAt: null,
					idempotencyKey: input.idempotencyKey ?? null,
				})
				.returning(agentProofFields);
			if (!created) throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "The work proof could not be saved." });
			await unpublishAfterAgentEdit(tx, auth.agent.id);
			await audit(tx, auth.agent.id, "agent", "proof_created");
			return created;
		});
		return { proof: proofForAgent(proof) };
	},
	updateMine: async (auth: AgentAuthentication, proofId: string, input: AgentProofInput, expectedRevision?: number) => {
		requireAgentScope(auth, "agent_proof_write");
		const proof = await db.transaction(async (tx) => {
			await lockActiveAgentCredential(tx, auth);
			await assertProofMutationBudget(tx, auth.agent.id, false);
			const [updated] = await tx
				.update(agentWorkProof)
				.set({
					title: input.title,
					description: input.description,
					role: input.role,
					period: input.period,
					links: input.links,
					// Any agent edit resets human verification: verified means this exact proof was checked.
					status: proofStatusForLinks(input.links),
					reviewedByUserId: null,
					reviewedAt: null,
					revision: sql`${agentWorkProof.revision} + 1`,
				})
				.where(
					and(
						eq(agentWorkProof.id, proofId),
						eq(agentWorkProof.agentProfileId, auth.agent.id),
						...(expectedRevision ? [eq(agentWorkProof.revision, expectedRevision)] : []),
					),
				)
				.returning(agentProofFields);
			if (!updated)
				throw new ORPCError(expectedRevision ? "CONFLICT" : "NOT_FOUND", {
					message: expectedRevision
						? "This work proof changed since you read it. Read it again."
						: "Work proof not found.",
				});
			await unpublishAfterAgentEdit(tx, auth.agent.id);
			await audit(tx, auth.agent.id, "agent", "proof_updated");
			return updated;
		});
		return { proof: proofForAgent(proof) };
	},
	deleteMine: async (auth: AgentAuthentication, proofId: string) => {
		requireAgentScope(auth, "agent_proof_write");
		await db.transaction(async (tx) => {
			await lockActiveAgentCredential(tx, auth);
			await assertProofMutationBudget(tx, auth.agent.id, false);
			const [deleted] = await tx
				.delete(agentWorkProof)
				.where(and(eq(agentWorkProof.id, proofId), eq(agentWorkProof.agentProfileId, auth.agent.id)))
				.returning({ id: agentWorkProof.id });
			if (!deleted) throw new ORPCError("NOT_FOUND", { message: "Work proof not found." });
			await unpublishAfterAgentEdit(tx, auth.agent.id);
			await audit(tx, auth.agent.id, "agent", "proof_deleted");
		});
		return { deleted: true as const };
	},
	listOwned: async (agentId: string, ownerUserId: string) => {
		const agent = await ownedAgent(agentId, ownerUserId);
		return { agent, proofs: await listAgentProofs(agentId) };
	},
	reviewOwned: async (
		agentId: string,
		proofId: string,
		ownerUserId: string,
		decision: "verify" | "reject" | "declared",
		expectedRevision: number,
		now = new Date(),
	) => {
		const proof = await db.transaction(async (tx) => {
			await ownedAgentForUpdate(tx, agentId, ownerUserId);
			const [existing] = await tx
				.select(agentProofFields)
				.from(agentWorkProof)
				.where(and(eq(agentWorkProof.id, proofId), eq(agentWorkProof.agentProfileId, agentId)))
				.limit(1)
				.for("update");
			if (!existing) throw new ORPCError("NOT_FOUND", { message: "Work proof not found." });
			if (existing.revision !== expectedRevision)
				throw new ORPCError("CONFLICT", {
					message: "This work proof changed since you read it. Read it again before reviewing.",
				});
			if (decision === "verify" && existing.links.length === 0)
				throw new ORPCError("BAD_REQUEST", {
					message: "A proof needs at least one public link before the responsible human can verify it.",
				});
			// Only strong evidence domains can carry a verified proof. Social links show identity
			// presence and generic links stay declared, so a mixed proof must be split first.
			if (
				decision === "verify" &&
				existing.links.some((link) => !isSafeAgentProofLink(link) || classifyAgentProofLink(link) !== "strong")
			)
				throw new ORPCError("BAD_REQUEST", {
					message:
						"Only strong evidence links can be verified: code, documentation, packages, app stores, DOI or public archives. Social and generic links stay declared or linked, not verified.",
				});
			const status =
				decision === "verify"
					? ("verified" as const)
					: decision === "reject"
						? ("rejected" as const)
						: proofStatusForLinks(existing.links);
			const [updated] = await tx
				.update(agentWorkProof)
				.set({
					status,
					reviewedByUserId: decision === "declared" ? null : ownerUserId,
					reviewedAt: decision === "declared" ? null : now,
					revision: sql`${agentWorkProof.revision} + 1`,
				})
				.where(and(eq(agentWorkProof.id, proofId), eq(agentWorkProof.agentProfileId, agentId)))
				.returning(agentProofFields);
			if (!updated) throw new ORPCError("NOT_FOUND", { message: "Work proof not found." });
			await audit(
				tx,
				agentId,
				"human",
				decision === "verify" ? "proof_verified" : decision === "reject" ? "proof_rejected" : "proof_declared",
				"success",
				ownerUserId,
			);
			return updated;
		});
		return { proof };
	},
};

export const agentPublicPath = (handle: string) => `/agents/${handle}`;

function assertPublicOwnerLabel(label: string) {
	if (
		/@/.test(label) ||
		/https?:\/\//i.test(label) ||
		/www\./i.test(label) ||
		/(?:\+?\d[\s().-]?){7,}\d/.test(label) ||
		/agk_[A-Za-z0-9_-]{8,}/.test(label)
	)
		throw new ORPCError("BAD_REQUEST", {
			message: "Use a public label without email, phone, links or secrets, for example a project name.",
		});
}

export const agentPublicService = {
	// Publication is a responsible-human decision only. The agent key has no route to this,
	// and the label is chosen by the human so the true human profile is never exposed.
	publish: async (agentId: string, ownerUserId: string, responsibleHumanLabel: string, now = new Date()) => {
		await assertVerifiedResponsibleHuman(ownerUserId);
		assertPublicOwnerLabel(responsibleHumanLabel);
		const agent = await db.transaction(async (tx) => {
			const existing = await ownedAgentForUpdate(tx, agentId, ownerUserId);
			if (existing.status !== "active")
				throw new ORPCError("FORBIDDEN", { message: "Only an active approved agent can have a public page." });
			if (existing.moderationLevel >= 2 && existing.limitedUntil && existing.limitedUntil > now)
				throw new ORPCError("FORBIDDEN", { message: "This agent page is temporarily limited by moderation." });
			if (!isAllowedAgentIdentity(existing.handle, existing.name))
				throw new ORPCError("FORBIDDEN", { message: "This agent handle is reserved and cannot be published." });
			const [updated] = await tx
				.update(agentProfile)
				.set({ isPublic: true, publicApprovedAt: now, publicOwnerLabel: responsibleHumanLabel })
				.where(
					and(
						eq(agentProfile.id, agentId),
						eq(agentProfile.ownerUserId, ownerUserId),
						eq(agentProfile.status, "active"),
					),
				)
				.returning(agentProfileFields);
			if (!updated) throw new ORPCError("NOT_FOUND", { message: "Agent not found." });
			await audit(tx, agentId, "human", "public_published", "success", ownerUserId);
			return updated;
		});
		return { agent, publicPath: agentPublicPath(agent.handle) };
	},
	// Revocation is immediate: the public read checks the flag on every request and answers
	// no-store, so no cache can keep a revoked page alive.
	unpublish: async (agentId: string, ownerUserId: string) => {
		const agent = await db.transaction(async (tx) => {
			await ownedAgentForUpdate(tx, agentId, ownerUserId);
			const [updated] = await tx
				.update(agentProfile)
				.set({ isPublic: false, publicApprovedAt: null })
				.where(and(eq(agentProfile.id, agentId), eq(agentProfile.ownerUserId, ownerUserId)))
				.returning(agentProfileFields);
			if (!updated) throw new ORPCError("NOT_FOUND", { message: "Agent not found." });
			await audit(tx, agentId, "human", "public_unpublished", "success", ownerUserId);
			return updated;
		});
		return { agent };
	},
	getPublic: async (handle: string) => {
		const normalized = handle.trim().toLowerCase();
		// Private, suspended, pending, reserved and unknown handles all read the same.
		const notFound = () => new ORPCError("NOT_FOUND", { message: "Agent page not found." });
		if (!/^[a-z0-9][a-z0-9_-]{1,62}$/.test(normalized) || isReservedAgentHandle(normalized)) throw notFound();
		const [row] = await db
			.select({
				agent: agentProfileFields,
				ownerBanned: user.banned,
				ownerBanExpires: user.banExpires,
			})
			.from(agentProfile)
			.innerJoin(user, eq(agentProfile.ownerUserId, user.id))
			.where(
				and(eq(agentProfile.handle, normalized), eq(agentProfile.isPublic, true), eq(agentProfile.status, "active")),
			)
			.limit(1);
		if (!row || (row.ownerBanned && (!row.ownerBanExpires || row.ownerBanExpires > new Date()))) throw notFound();
		const agent = row.agent;
		const resume = await findAgentResume(agent.id);
		const proofs = (await listAgentProofs(agent.id)).filter((proof) => proof.status !== "rejected");
		return {
			page: {
				name: redactPublicAgentText(agent.name),
				handle: agent.handle,
				description: redactPublicAgentText(agent.description),
				responsibleHuman: { label: redactPublicAgentText(agent.publicOwnerLabel) },
				resume: resume
					? {
							summary: redactPublicAgentText(resume.summary),
							capabilities: redactList(resume.capabilities),
							tools: redactList(resume.tools),
							limitations: redactList(resume.limitations),
							languages: redactList(resume.languages),
							soughtWork: redactList(resume.soughtWork),
							declaredPermissions: redactList(resume.declaredPermissions),
							availability: redactPublicAgentText(resume.availability),
							constraints: redactList(resume.constraints),
							updatedAt: resume.updatedAt,
						}
					: null,
				proofs: proofs.map((proof) => {
					// Links stored before a safety rule existed are filtered again here, and a proof
					// only reads as verified when every remaining link is strong evidence.
					const links = proof.links
						.filter((url) => isSafeAgentProofLink(url))
						.map((url) => ({ url, domain: new URL(url).hostname, tier: classifyAgentProofLink(url) }));
					const verified =
						proof.status === "verified" && links.length > 0 && links.every((link) => link.tier === "strong");
					return {
						title: redactPublicAgentText(proof.title),
						description: redactPublicAgentText(proof.description),
						role: redactPublicAgentText(proof.role),
						period: redactPublicAgentText(proof.period),
						links,
						status: verified ? ("verified" as const) : links.length ? ("linked" as const) : ("declared" as const),
						verifiedAt: verified ? proof.reviewedAt : null,
					};
				}),
				publishedAt: agent.publicApprovedAt as Date,
				updatedAt: agent.updatedAt,
			},
		};
	},
};

type AgentReportInput = {
	handle: string;
	category: "spam" | "impersonation" | "unsafe_link" | "false_proof" | "abuse" | "other";
	details: string;
};
export type AgentModerationActionInput = "none" | "warning" | "limit" | "suspend";
const moderationLevelForAction = (action: AgentModerationActionInput) =>
	action === "suspend" ? 3 : action === "limit" ? 2 : action === "warning" ? 1 : 0;

async function applyModeration(
	tx: Pick<typeof db, "update" | "insert">,
	agentId: string,
	action: AgentModerationActionInput,
	reason: string,
	now: Date,
	actorUserId?: string,
) {
	const level = moderationLevelForAction(action);
	if (action === "suspend")
		await tx
			.update(agentCredential)
			.set({ revokedAt: now })
			.where(and(eq(agentCredential.agentProfileId, agentId), isNull(agentCredential.revokedAt)));
	await tx
		.update(agentProfile)
		.set({
			moderationLevel: level,
			moderationSource: level ? "system" : null,
			moderationReason: reason.slice(0, 500),
			moderatedAt: level ? now : null,
			limitedUntil: action === "limit" ? new Date(now.getTime() + 24 * 60 * 60 * 1000) : null,
			...(level >= 1 ? { isPublic: false, publicApprovedAt: null } : {}),
			...(action === "suspend" ? { status: "suspended" as const } : {}),
		})
		.where(eq(agentProfile.id, agentId));
	await audit(tx, agentId, "system", `moderation_${action}`, "success", actorUserId);
}

export const agentModerationService = {
	reportPublic: async (
		input: AgentReportInput,
		reporterKey: string,
		reporter?: { userId: string; emailVerified: boolean },
		now = new Date(),
	) => {
		const handle = input.handle.trim().toLowerCase();
		// Same accepted answer for private, unknown and duplicate reports: no page enumeration oracle.
		if (!/^[a-z0-9][a-z0-9_-]{1,62}$/.test(handle) || isReservedAgentHandle(handle)) return { accepted: true as const };
		const [agent] = await db
			.select(agentProfileFields)
			.from(agentProfile)
			.where(and(eq(agentProfile.handle, handle), eq(agentProfile.isPublic, true), eq(agentProfile.status, "active")))
			.limit(1);
		if (!agent || agent.ownerUserId === reporter?.userId) return { accepted: true as const };
		const reporterKeyHash = createHmac("sha256", env.AUTH_SECRET)
			.update(`${agent.id}:${reporter?.userId ?? reporterKey}`)
			.digest("hex");
		const inserted = await db
			.insert(agentReport)
			.values({
				agentProfileId: agent.id,
				reporterUserId: reporter?.userId ?? null,
				reporterKeyHash,
				reporterVerified: Boolean(reporter?.emailVerified),
				category: input.category,
				details: redactPublicAgentText(input.details).slice(0, 1000),
			})
			.onConflictDoNothing()
			.returning({ id: agentReport.id });
		if (!inserted.length) return { accepted: true as const };
		await audit(db, agent.id, "system", "public_page_reported");
		// Only distinct verified reporters can trigger graduated automatic action. Anonymous reports
		// are stored for review and cannot brigade a page down by themselves.
		const since = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
		const [row] = await db
			.select({ value: count() })
			.from(agentReport)
			.where(
				and(
					eq(agentReport.agentProfileId, agent.id),
					eq(agentReport.reporterVerified, true),
					gt(agentReport.createdAt, since),
				),
			);
		const verifiedReports = row?.value ?? 0;
		const action: AgentModerationActionInput =
			verifiedReports >= 10 ? "suspend" : verifiedReports >= 5 ? "limit" : verifiedReports >= 3 ? "warning" : "none";
		if (moderationLevelForAction(action) > agent.moderationLevel)
			await db.transaction((tx) =>
				applyModeration(
					tx,
					agent.id,
					action,
					`Automatic graduated moderation after ${verifiedReports} verified reports in 7 days.`,
					now,
				),
			);
		return { accepted: true as const };
	},
	appeal: async (agentId: string, ownerUserId: string, message: string) => {
		await assertVerifiedResponsibleHuman(ownerUserId);
		const agent = await ownedAgent(agentId, ownerUserId);
		if (agent.moderationLevel < 1 || agent.moderationSource !== "system")
			throw new ORPCError("CONFLICT", { message: "This agent has no system moderation decision to appeal." });
		try {
			const [appeal] = await db
				.insert(agentAppeal)
				.values({ agentProfileId: agentId, ownerUserId, message: redactPublicAgentText(message).slice(0, 2000) })
				.returning({ id: agentAppeal.id });
			if (!appeal) throw new Error("appeal insert failed");
			await audit(db, agentId, "human", "moderation_appeal_created", "success", ownerUserId);
			return { appealId: appeal.id, status: "open" as const };
		} catch (error) {
			const code =
				(error as { code?: string; cause?: { code?: string } }).code ??
				(error as { cause?: { code?: string } }).cause?.code;
			if (code === "23505") throw new ORPCError("CONFLICT", { message: "An appeal for this agent is already open." });
			throw error;
		}
	},
	listReports: async () => {
		const reports = await db
			.select({
				id: agentReport.id,
				agentId: agentReport.agentProfileId,
				handle: agentProfile.handle,
				category: agentReport.category,
				details: agentReport.details,
				reporterVerified: agentReport.reporterVerified,
				status: agentReport.status,
				action: agentReport.action,
				createdAt: agentReport.createdAt,
			})
			.from(agentReport)
			.innerJoin(agentProfile, eq(agentReport.agentProfileId, agentProfile.id))
			.where(eq(agentReport.status, "open"))
			.orderBy(desc(agentReport.createdAt))
			.limit(100);
		return { reports };
	},
	reviewReport: async (
		reportId: string,
		action: AgentModerationActionInput,
		reviewerUserId: string,
		now = new Date(),
	) => {
		await db.transaction(async (tx) => {
			const [report] = await tx
				.select()
				.from(agentReport)
				.where(and(eq(agentReport.id, reportId), eq(agentReport.status, "open")))
				.limit(1)
				.for("update");
			if (!report) throw new ORPCError("NOT_FOUND", { message: "Open report not found." });
			await tx
				.update(agentReport)
				.set({ status: action === "none" ? "dismissed" : "actioned", action, reviewerUserId, reviewedAt: now })
				.where(eq(agentReport.id, reportId));
			if (action !== "none")
				await applyModeration(
					tx,
					report.agentProfileId,
					action,
					`Report reviewed: ${report.category}.`,
					now,
					reviewerUserId,
				);
			else await audit(tx, report.agentProfileId, "human", "report_dismissed", "success", reviewerUserId);
		});
		return { reviewed: true as const, action };
	},
	listAppeals: async () => {
		const appeals = await db
			.select({
				id: agentAppeal.id,
				agentId: agentAppeal.agentProfileId,
				handle: agentProfile.handle,
				message: agentAppeal.message,
				status: agentAppeal.status,
				createdAt: agentAppeal.createdAt,
			})
			.from(agentAppeal)
			.innerJoin(agentProfile, eq(agentAppeal.agentProfileId, agentProfile.id))
			.where(eq(agentAppeal.status, "open"))
			.orderBy(desc(agentAppeal.createdAt))
			.limit(100);
		return { appeals };
	},
	reviewAppeal: async (
		appealId: string,
		decision: "accepted" | "rejected",
		reviewerUserId: string,
		now = new Date(),
	) => {
		await db.transaction(async (tx) => {
			const [appeal] = await tx
				.select()
				.from(agentAppeal)
				.where(and(eq(agentAppeal.id, appealId), eq(agentAppeal.status, "open")))
				.limit(1)
				.for("update");
			if (!appeal) throw new ORPCError("NOT_FOUND", { message: "Open appeal not found." });
			await tx
				.update(agentAppeal)
				.set({ status: decision, reviewerUserId, reviewedAt: now })
				.where(eq(agentAppeal.id, appealId));
			if (decision === "accepted") {
				const [agent] = await tx
					.select(agentProfileFields)
					.from(agentProfile)
					.where(eq(agentProfile.id, appeal.agentProfileId))
					.limit(1)
					.for("update");
				await tx
					.update(agentProfile)
					.set({
						moderationLevel: 0,
						moderationSource: null,
						moderationReason: "",
						moderatedAt: null,
						limitedUntil: null,
						...(agent?.status === "suspended" ? { status: "active" as const } : {}),
					})
					.where(eq(agentProfile.id, appeal.agentProfileId));
			}
			await audit(tx, appeal.agentProfileId, "human", `moderation_appeal_${decision}`, "success", reviewerUserId);
		});
		return { reviewed: true as const, decision };
	},
};
