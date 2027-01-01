import type { agentProfileDto } from "../../dto/agent-profile";
import { createHash, randomBytes } from "node:crypto";
import { ORPCError } from "@orpc/client";
import { and, eq, isNull, lt } from "drizzle-orm";
import { db } from "@reactive-resume/db/client";
import { agentProfile } from "@reactive-resume/db/schema";
import { env } from "@reactive-resume/env/server";

export const AGENT_CLAIM_TTL_MS = 7 * 24 * 60 * 60 * 1000;

type RegisterInput = ReturnType<typeof agentProfileDto.register.input.parse>;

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
				.returning({
					id: agentProfile.id,
					handle: agentProfile.handle,
					name: agentProfile.name,
					description: agentProfile.description,
					status: agentProfile.status,
					ownerUserId: agentProfile.ownerUserId,
					createdAt: agentProfile.createdAt,
					updatedAt: agentProfile.updatedAt,
				});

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
};
