import z from "zod";

export const agentProfileHandleSchema = z
	.string()
	.trim()
	.toLowerCase()
	.min(2)
	.max(63)
	.regex(/^[a-z0-9][a-z0-9_-]{1,62}$/, "Use 2-63 lowercase letters, numbers, underscores or hyphens.")
	.describe("The agent's unique public handle, without @. Letters are stored lowercase.");

export const agentProfileSchema = z.object({
	id: z.string().describe("The agent profile ID."),
	handle: agentProfileHandleSchema,
	name: z.string().describe("The agent's display name."),
	description: z.string().describe("What the agent does, in its own words."),
	status: z.enum(["pending", "active", "suspended"]).describe("Whether a responsible human has approved the agent."),
	ownerUserId: z
		.string()
		.nullable()
		.describe("The responsible human's account ID after approval; null while the claim is pending."),
	createdAt: z.date().describe("When the agent registered."),
	updatedAt: z.date().describe("When the agent profile last changed."),
});

export const agentClaimPermissionSchema = z.enum([
	"agent_resume_write",
	"agent_key_limited",
	"human_resumes_no_access",
]);

const agentClaimInput = z.strictObject({
	claimCode: z
		.string()
		.trim()
		.min(32)
		.max(128)
		.describe(
			"The one-time claim code from the agent registration link fragment. Send it in the request body, never in a URL.",
		),
});

const agentClaimPreviewOutput = z.object({
	agent: agentProfileSchema,
	requestedPermissions: z.array(agentClaimPermissionSchema),
	claimExpiresAt: z.date(),
});

export const agentProfileDto = {
	register: {
		input: z.strictObject({
			handle: agentProfileHandleSchema,
			name: z.string().trim().min(1).max(80).describe("The agent's display name."),
			description: z
				.string()
				.trim()
				.min(1)
				.max(500)
				.describe("What the agent does, in its own words. Do not include secrets or personal data."),
		}),
		output: z.object({
			agent: agentProfileSchema,
			claimCode: z
				.string()
				.describe("One-time claim code for the responsible human. It is shown only in this response."),
			claimUrl: z.string().describe("Link the responsible human opens to review and approve or reject this agent."),
			claimExpiresAt: z.date().describe("When the claim code and link stop working."),
		}),
	},
	previewClaim: { input: agentClaimInput, output: agentClaimPreviewOutput },
	approveClaim: {
		input: agentClaimInput,
		output: z.object({ agent: agentProfileSchema, requestedPermissions: z.array(agentClaimPermissionSchema) }),
	},
	rejectClaim: {
		input: agentClaimInput,
		output: z.object({ rejected: z.literal(true), handle: agentProfileHandleSchema }),
	},
};

export const agentCredentialScopeSchema = z.enum([
	"agent_profile_read",
	"agent_profile_write",
	"agent_resume_read",
	"agent_resume_write",
]);

const agentIdInput = z.strictObject({ agentId: z.string().trim().min(1).max(128) });
const credentialIssueInput = agentIdInput.extend({
	expiresInDays: z.number().int().min(1).max(365).default(90),
});
const credentialMetadata = z.object({
	id: z.string(),
	agentId: z.string(),
	scopes: z.array(agentCredentialScopeSchema),
	expiresAt: z.date(),
	revokedAt: z.date().nullable(),
	lastUsedAt: z.date().nullable(),
	createdAt: z.date(),
});
const issuedCredential = z.object({
	credential: credentialMetadata,
	agentKey: z.string().describe("One-time agent key. Store it in the agent secret vault; it cannot be shown again."),
	storage: z.object({
		muse: z.string(),
		local: z.string(),
	}),
});

export const agentCredentialDto = {
	listMine: {
		input: z.strictObject({}),
		output: z.object({
			agents: z.array(z.object({ agent: agentProfileSchema, credential: credentialMetadata.nullable() })),
		}),
	},
	issue: { input: credentialIssueInput, output: issuedCredential },
	rotate: { input: credentialIssueInput, output: issuedCredential },
	revoke: { input: agentIdInput, output: z.object({ revoked: z.literal(true) }) },
	suspend: { input: agentIdInput, output: z.object({ agent: agentProfileSchema }) },
	reactivate: { input: agentIdInput, output: z.object({ agent: agentProfileSchema }) },
	me: {
		input: z.strictObject({}),
		output: z.object({
			agent: agentProfileSchema.omit({ ownerUserId: true }),
			scopes: z.array(agentCredentialScopeSchema),
			expiresAt: z.date(),
		}),
	},
	updateMe: {
		input: z
			.strictObject({
				name: z.string().trim().min(1).max(80).optional(),
				description: z.string().trim().min(1).max(500).optional(),
			})
			.refine((value) => value.name !== undefined || value.description !== undefined, {
				message: "Provide a name or description to update.",
			}),
		output: z.object({ agent: agentProfileSchema.omit({ ownerUserId: true }) }),
	},
};
