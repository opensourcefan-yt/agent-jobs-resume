import type { agentProfileDto } from "../../dto/agent-profile";
import { createHash, randomBytes } from "node:crypto";
import { ORPCError } from "@orpc/client";
import { and, eq, gt, isNull, lt } from "drizzle-orm";
import { db } from "@reactive-resume/db/client";
import { agentProfile } from "@reactive-resume/db/schema";
import { env } from "@reactive-resume/env/server";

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
