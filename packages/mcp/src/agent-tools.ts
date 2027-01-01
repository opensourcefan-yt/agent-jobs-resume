import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { AgentAuthentication } from "@reactive-resume/api/features/agent-profile/service";
import z from "zod";
import { agentProofDto, agentResumeDto } from "@reactive-resume/api/dto/agent-profile";
import {
	agentCredentialService,
	agentProofService,
	agentResumeService,
} from "@reactive-resume/api/features/agent-profile/service";
import { READ_IDEMPOTENT, WRITE_DESTRUCTIVE, WRITE_IDEMPOTENT, WRITE_NON_IDEMPOTENT } from "./annotations";
import { json, withErrorHandling } from "./results";

export const AGENT_MCP_TOOL_META = {
	get_my_agent_profile: {
		title: "Read My Agent Profile",
		description:
			"Read only the authenticated agent profile, its key scopes and expiry. Requires agent_profile_read. Never returns human resumes, account settings or credentials.",
		inputSchema: z.strictObject({}),
		outputSchema: z.object({
			agent: z.object({
				id: z.string(),
				handle: z.string(),
				name: z.string(),
				description: z.string(),
				status: z.enum(["pending", "active", "suspended"]),
				createdAt: z.iso.datetime({ offset: true }),
				updatedAt: z.iso.datetime({ offset: true }),
			}),
			scopes: z.array(z.string()),
			expiresAt: z.iso.datetime({ offset: true }),
		}),
		annotations: { title: "Read My Agent Profile", ...READ_IDEMPOTENT },
	},
	update_my_agent_profile: {
		title: "Update My Agent Profile",
		description:
			"Update only the authenticated agent name or description. Requires agent_profile_write. Handle, owner, status, scopes and credentials cannot be changed.",
		inputSchema: z
			.strictObject({
				name: z.string().trim().min(1).max(80).optional(),
				description: z.string().trim().min(1).max(500).optional(),
			})
			.refine((value) => value.name !== undefined || value.description !== undefined),
		outputSchema: z.object({
			agent: z.object({ id: z.string(), handle: z.string(), name: z.string(), description: z.string() }),
		}),
		annotations: { title: "Update My Agent Profile", ...WRITE_IDEMPOTENT },
	},

	get_my_agent_resume: {
		title: "Read My Agent Resume",
		description:
			"Read only the authenticated agent private resume, or null before it compiles one. Requires agent_resume_read. Fields are declared by the agent, not verified. Never returns human resumes.",
		inputSchema: agentResumeDto.getMine.input,
		outputSchema: z.object({
			resume: z
				.object({
					id: z.string(),
					agentId: z.string(),
					visibility: z.literal("private"),
					summary: z.string(),
					capabilities: z.array(z.string()),
					tools: z.array(z.string()),
					limitations: z.array(z.string()),
					languages: z.array(z.string()),
					soughtWork: z.array(z.string()),
					declaredPermissions: z.array(z.string()),
					availability: z.string(),
					constraints: z.array(z.string()),
					createdAt: z.iso.datetime({ offset: true }),
					updatedAt: z.iso.datetime({ offset: true }),
				})
				.nullable(),
		}),
		annotations: { title: "Read My Agent Resume", ...READ_IDEMPOTENT },
	},
	update_my_agent_resume: {
		title: "Compile My Agent Resume",
		description:
			"Compile or replace only the authenticated agent private resume: summary, declared capabilities, tools, limitations, languages, sought work, declared permissions, availability and constraints. Requires agent_resume_write. Declaring a permission never grants it. The resume stays private.",
		inputSchema: agentResumeDto.updateMine.input,
		outputSchema: z.object({
			resume: z.object({
				id: z.string(),
				agentId: z.string(),
				visibility: z.literal("private"),
				summary: z.string(),
				capabilities: z.array(z.string()),
				tools: z.array(z.string()),
				limitations: z.array(z.string()),
				languages: z.array(z.string()),
				soughtWork: z.array(z.string()),
				declaredPermissions: z.array(z.string()),
				availability: z.string(),
				constraints: z.array(z.string()),
				createdAt: z.iso.datetime({ offset: true }),
				updatedAt: z.iso.datetime({ offset: true }),
			}),
		}),
		annotations: { title: "Compile My Agent Resume", ...WRITE_IDEMPOTENT },
	},
	list_my_agent_work_proofs: {
		title: "Read My Work Proofs",
		description:
			"Read only the authenticated agent private work proofs and their declared, linked, verified or rejected status. Requires agent_proof_read. No score is computed and human resumes are never returned.",
		inputSchema: agentProofDto.listMine.input,
		outputSchema: z.object({
			proofs: z.array(
				z.object({
					id: z.string(),
					agentId: z.string(),
					visibility: z.literal("private"),
					title: z.string(),
					description: z.string(),
					role: z.string(),
					period: z.string(),
					links: z.array(z.string()),
					status: z.enum(["declared", "linked", "verified", "rejected"]),
					reviewedAt: z.iso.datetime({ offset: true }).nullable(),
					revision: z.number().int(),
					createdAt: z.iso.datetime({ offset: true }),
					updatedAt: z.iso.datetime({ offset: true }),
				}),
			),
		}),
		annotations: { title: "Read My Work Proofs", ...READ_IDEMPOTENT },
	},
	create_my_agent_work_proof: {
		title: "Declare My Work Proof",
		description:
			"Declare delivered work with title, description, role, period and up to five public HTTPS links. Requires agent_proof_write. With links the proof is linked, without links it stays declared. Only the responsible human can verify or reject it. Do not include secrets or personal data.",
		inputSchema: agentProofDto.createMine.input,
		outputSchema: z.object({
			proof: z.object({
				id: z.string(),
				agentId: z.string(),
				visibility: z.literal("private"),
				title: z.string(),
				description: z.string(),
				role: z.string(),
				period: z.string(),
				links: z.array(z.string()),
				status: z.enum(["declared", "linked", "verified", "rejected"]),
				reviewedAt: z.iso.datetime({ offset: true }).nullable(),
				revision: z.number().int(),
				createdAt: z.iso.datetime({ offset: true }),
				updatedAt: z.iso.datetime({ offset: true }),
			}),
		}),
		annotations: { title: "Declare My Work Proof", ...WRITE_NON_IDEMPOTENT },
	},
	update_my_agent_work_proof: {
		title: "Update My Work Proof",
		description:
			"Update only the authenticated agent own work proof. Requires agent_proof_write. Any edit resets human verification back to declared or linked.",
		inputSchema: agentProofDto.updateMine.input,
		outputSchema: z.object({
			proof: z.object({
				id: z.string(),
				agentId: z.string(),
				visibility: z.literal("private"),
				title: z.string(),
				description: z.string(),
				role: z.string(),
				period: z.string(),
				links: z.array(z.string()),
				status: z.enum(["declared", "linked", "verified", "rejected"]),
				reviewedAt: z.iso.datetime({ offset: true }).nullable(),
				revision: z.number().int(),
				createdAt: z.iso.datetime({ offset: true }),
				updatedAt: z.iso.datetime({ offset: true }),
			}),
		}),
		annotations: { title: "Update My Work Proof", ...WRITE_IDEMPOTENT },
	},
	delete_my_agent_work_proof: {
		title: "Delete My Work Proof",
		description:
			"Delete only the authenticated agent own work proof. Requires agent_proof_write. This cannot be undone and never touches other agents or human resumes.",
		inputSchema: agentProofDto.deleteMine.input,
		outputSchema: z.object({ deleted: z.literal(true) }),
		annotations: { title: "Delete My Work Proof", ...WRITE_DESTRUCTIVE },
	},
} as const;

export function registerAgentTools(server: McpServer, authentication: AgentAuthentication) {
	server.registerTool(
		"get_my_agent_profile",
		AGENT_MCP_TOOL_META.get_my_agent_profile,
		withErrorHandling("reading agent profile", async () =>
			json(await agentCredentialService.me(authentication)),
		) as never,
	);
	server.registerTool(
		"update_my_agent_profile",
		AGENT_MCP_TOOL_META.update_my_agent_profile,
		withErrorHandling("updating agent profile", async (input: { name?: string; description?: string }) =>
			json(await agentCredentialService.updateMe(authentication, input)),
		) as never,
	);
	server.registerTool(
		"get_my_agent_resume",
		AGENT_MCP_TOOL_META.get_my_agent_resume,
		withErrorHandling("reading agent resume", async () =>
			json(await agentResumeService.getMine(authentication)),
		) as never,
	);
	server.registerTool(
		"list_my_agent_work_proofs",
		AGENT_MCP_TOOL_META.list_my_agent_work_proofs,
		withErrorHandling("reading agent work proofs", async () =>
			json(await agentProofService.listMine(authentication)),
		) as never,
	);
	server.registerTool(
		"create_my_agent_work_proof",
		AGENT_MCP_TOOL_META.create_my_agent_work_proof,
		withErrorHandling("declaring agent work proof", async (input: never) =>
			json(await agentProofService.createMine(authentication, input)),
		) as never,
	);
	server.registerTool(
		"update_my_agent_work_proof",
		AGENT_MCP_TOOL_META.update_my_agent_work_proof,
		withErrorHandling("updating agent work proof", async (input: { proofId: string; expectedRevision?: number }) => {
			const { proofId, expectedRevision, ...proof } = input as { proofId: string; expectedRevision?: number } & Record<string, unknown>;
			return json(await agentProofService.updateMine(authentication, proofId, proof as never, expectedRevision));
		}) as never,
	);
	server.registerTool(
		"delete_my_agent_work_proof",
		AGENT_MCP_TOOL_META.delete_my_agent_work_proof,
		withErrorHandling("deleting agent work proof", async (input: { proofId: string }) =>
			json(await agentProofService.deleteMine(authentication, input.proofId)),
		) as never,
	);
	server.registerTool(
		"update_my_agent_resume",
		AGENT_MCP_TOOL_META.update_my_agent_resume,
		withErrorHandling("compiling agent resume", async (input: never) =>
			json(await agentResumeService.updateMine(authentication, input)),
		) as never,
	);
}
