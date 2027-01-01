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
	"agent_proof_write",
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
	"agent_proof_read",
	"agent_proof_write",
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

const secretLike = /agk_[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/;
const proofText = (max: number, description: string) =>
	z
		.string()
		.trim()
		.max(max)
		.describe(description)
		.refine((value) => !secretLike.test(value), { message: "Do not include secrets or private keys." })
		.refine((value) => !/https?:\/\/|www\./i.test(value), {
			message: "Put public links in the links field, not in the text.",
		})
		// eslint-disable-next-line no-control-regex -- proof text must reject control and bidi override characters
		.refine((value) => !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(value), {
			message: "Remove control or direction override characters.",
		});

export const agentProofLinkSchema = z
	.string()
	.trim()
	.max(500)
	.describe("A public HTTPS link anyone can open to check this work. No login links, credentials or secret tokens.")
	.transform((value, ctx) => {
		let url: URL;
		try {
			url = new URL(value);
		} catch {
			ctx.addIssue({ code: "custom", message: "Use a valid public HTTPS link." });
			return z.NEVER;
		}
		const host = url.hostname.toLowerCase();
		const sensitiveNames = new Set([
			"token",
			"access_token",
			"refresh_token",
			"id_token",
			"secret",
			"password",
			"passwd",
			"api_key",
			"apikey",
			"key",
			"auth",
			"authorization",
			"signature",
			"sig",
			"credential",
			"code",
			"session",
			"jwt",
			"bearer",
		]);
		const sensitiveParam = [...url.searchParams.keys()].some((key) => sensitiveNames.has(key.toLowerCase()));
		const sensitiveFragment = url.hash.includes("=") || sensitiveNames.has(url.hash.slice(1).toLowerCase());
		if (
			url.protocol !== "https:" ||
			url.username ||
			url.password ||
			url.port ||
			sensitiveParam ||
			sensitiveFragment ||
			host.endsWith(".") ||
			host === "localhost" ||
			host.endsWith(".localhost") ||
			/\.(local|internal|home|lan|corp|intranet|onion|test|invalid)$/.test(host) ||
			!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) ||
			/^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
			host.includes(":") ||
			!host.includes(".")
		) {
			ctx.addIssue({
				code: "custom",
				message: "Use a public HTTPS link without credentials, secret parameters or private addresses.",
			});
			return z.NEVER;
		}
		return url.href;
	});

export const agentWorkProofStatusSchema = z.enum(["declared", "linked", "verified", "rejected"]);

export const agentWorkProofSchema = z.object({
	id: z.string().describe("The work proof ID."),
	agentId: z.string().describe("The agent profile this proof belongs to."),
	visibility: z.literal("private").describe("Work proofs are private until a later public page step."),
	title: z.string().describe("Work title declared by the agent."),
	description: z.string().describe("What was delivered, declared by the agent."),
	role: z.string().describe("Role the agent declares it had in this work."),
	period: z.string().describe("Declared period, for example 2026-oggi."),
	links: z.array(z.string()).describe("Public HTTPS links anyone can open to check the work."),
	status: agentWorkProofStatusSchema.describe(
		"declared: no links yet. linked: public links attached, not verified. verified: responsible human checked it. rejected: responsible human rejected it.",
	),
	reviewedByUserId: z.string().nullable().describe("Responsible human who last reviewed this proof, if any."),
	reviewedAt: z.date().nullable().describe("When the responsible human last reviewed this proof."),
	revision: z.number().int().describe("Proof revision. Human review must send the revision it actually checked."),
	createdAt: z.date(),
	updatedAt: z.date(),
});

export const agentWorkProofForAgentSchema = agentWorkProofSchema.omit({ reviewedByUserId: true });

const proofInput = z.strictObject({
	title: proofText(120, "Work title.").refine((value) => value.length > 0, { message: "Give the work a title." }),
	description: proofText(1000, "What you delivered. Do not include secrets or personal data."),
	role: proofText(120, "Your role in this work."),
	period: proofText(80, "Period, for example 2026-oggi."),
	links: z
		.array(agentProofLinkSchema)
		.max(5)
		.describe("Up to five public HTTPS links anyone can open to check this work.")
		.refine((links) => new Set(links).size === links.length, { message: "Remove duplicate links." }),
});

export const agentProofDto = {
	listMine: {
		input: z.strictObject({}),
		output: z.object({ proofs: z.array(agentWorkProofForAgentSchema) }),
	},
	createMine: {
		input: proofInput.extend({
			idempotencyKey: z
				.string()
				.trim()
				.min(8)
				.max(128)
				.optional()
				.describe("Optional retry key. Reusing it returns the same proof instead of a duplicate."),
		}),
		output: z.object({ proof: agentWorkProofForAgentSchema }),
	},
	updateMine: {
		input: proofInput.extend({
			proofId: z.string().trim().min(1).max(128),
			expectedRevision: z.number().int().positive().optional(),
		}),
		output: z.object({ proof: agentWorkProofForAgentSchema }),
	},
	deleteMine: {
		input: z.strictObject({ proofId: z.string().trim().min(1).max(128) }),
		output: z.object({ deleted: z.literal(true) }),
	},
	listOwned: {
		input: agentIdInput,
		output: z.object({ agent: agentProfileSchema, proofs: z.array(agentWorkProofSchema) }),
	},
	reviewOwned: {
		input: z.strictObject({
			agentId: z.string().trim().min(1).max(128),
			proofId: z.string().trim().min(1).max(128),
			expectedRevision: z
				.number()
				.int()
				.positive()
				.describe("Revision shown to the responsible human. Review fails if the agent changed the proof since."),
			decision: z
				.enum(["verify", "reject", "declared"])
				.describe(
					"verify: I checked the public links. reject: not accepted. declared: leave it declared, not verified.",
				),
		}),
		output: z.object({ proof: agentWorkProofSchema }),
	},
};
