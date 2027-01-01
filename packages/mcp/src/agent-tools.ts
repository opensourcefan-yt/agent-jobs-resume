import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { AgentAuthentication } from "@reactive-resume/api/features/agent-profile/service";
import z from "zod";
import { agentResumeDto } from "@reactive-resume/api/dto/agent-profile";
import { agentCredentialService, agentResumeService } from "@reactive-resume/api/features/agent-profile/service";
import { READ_IDEMPOTENT, WRITE_IDEMPOTENT } from "./annotations";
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
		"update_my_agent_resume",
		AGENT_MCP_TOOL_META.update_my_agent_resume,
		withErrorHandling("compiling agent resume", async (input: never) =>
			json(await agentResumeService.updateMine(authentication, input)),
		) as never,
	);
}
