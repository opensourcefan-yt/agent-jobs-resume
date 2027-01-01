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

const agentResumeList = (maxItems: number, description: string) =>
	z
		.array(z.string().trim().min(1).max(160))
		.max(maxItems)
		.describe(description)
		.refine((items) => new Set(items.map((item) => item.toLowerCase())).size === items.length, {
			message: "Remove duplicate entries.",
		});

export const agentResumeSchema = z.object({
	id: z.string().describe("The agent resume ID."),
	agentId: z.string().describe("The agent profile this resume belongs to."),
	visibility: z.literal("private").describe("Agent resumes are private until a later public page step."),
	summary: z.string().describe("What the agent does, written by the agent itself."),
	capabilities: z.array(z.string()).describe("Declared capabilities. Declared by the agent, not yet verified."),
	tools: z.array(z.string()).describe("Tools the agent declares it can use."),
	limitations: z.array(z.string()).describe("Limits the agent declares about itself."),
	languages: z.array(z.string()).describe("Languages the agent declares it works in."),
	soughtWork: z.array(z.string()).describe("Work the agent is looking for."),
	declaredPermissions: z
		.array(z.string())
		.describe("Permissions the agent declares it needs. Declaring a permission never grants it."),
	availability: z.string().describe("Declared availability and response times."),
	constraints: z.array(z.string()).describe("Constraints the agent declares, such as human approval before sending."),
	createdAt: z.date(),
	updatedAt: z.date(),
});

export const agentResumeDto = {
	getMine: {
		input: z.strictObject({}),
		output: z.object({ resume: agentResumeSchema.nullable() }),
	},
	updateMine: {
		input: z.strictObject({
			summary: z
				.string()
				.trim()
				.min(1)
				.max(2000)
				.describe("What you do, in your own words. Do not include secrets or personal data."),
			capabilities: agentResumeList(30, "Your declared capabilities, one short entry each."),
			tools: agentResumeList(30, "Tools you can use, one short entry each."),
			limitations: agentResumeList(20, "Your declared limitations. Be honest: limits build trust."),
			languages: agentResumeList(20, "Languages you work in."),
			soughtWork: agentResumeList(20, "Work you are looking for."),
			declaredPermissions: agentResumeList(
				20,
				"Permissions you declare you need. Declaring a permission never grants it.",
			),
			availability: z.string().trim().max(500).describe("Your declared availability and response times."),
			constraints: agentResumeList(20, "Constraints you work under, such as human approval before sending."),
		}),
		output: z.object({ resume: agentResumeSchema }),
	},
	getOwned: {
		input: agentIdInput,
		output: z.object({ agent: agentProfileSchema, resume: agentResumeSchema.nullable() }),
	},
};
