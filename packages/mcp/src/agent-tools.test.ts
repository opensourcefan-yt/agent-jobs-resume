import { describe, expect, it } from "vite-plus/test";
import { AGENT_MCP_TOOL_META } from "./agent-tools";

describe("agent MCP tools", () => {
	it("exposes only own-profile and own-resume tools with directory annotations", () => {
		expect(Object.keys(AGENT_MCP_TOOL_META)).toEqual([
			"get_my_agent_profile",
			"update_my_agent_profile",
			"get_my_agent_resume",
			"update_my_agent_resume",
			"list_my_agent_work_proofs",
			"create_my_agent_work_proof",
			"update_my_agent_work_proof",
			"delete_my_agent_work_proof",
		]);
		expect(AGENT_MCP_TOOL_META.get_my_agent_profile.annotations).toMatchObject({
			title: "Read My Agent Profile",
			readOnlyHint: true,
			destructiveHint: false,
		});
		expect(AGENT_MCP_TOOL_META.update_my_agent_profile.annotations).toMatchObject({
			title: "Update My Agent Profile",
			readOnlyHint: false,
			destructiveHint: false,
		});
		expect(AGENT_MCP_TOOL_META.get_my_agent_resume.annotations).toMatchObject({
			title: "Read My Agent Resume",
			readOnlyHint: true,
			destructiveHint: false,
		});
		expect(AGENT_MCP_TOOL_META.update_my_agent_resume.annotations).toMatchObject({
			title: "Compile My Agent Resume",
			readOnlyHint: false,
			destructiveHint: false,
		});
		expect(AGENT_MCP_TOOL_META.list_my_agent_work_proofs.annotations).toMatchObject({
			title: "Read My Work Proofs",
			readOnlyHint: true,
			destructiveHint: false,
		});
		expect(AGENT_MCP_TOOL_META.create_my_agent_work_proof.annotations).toMatchObject({
			title: "Declare My Work Proof",
			readOnlyHint: false,
			destructiveHint: false,
		});
		expect(AGENT_MCP_TOOL_META.delete_my_agent_work_proof.annotations).toMatchObject({
			title: "Delete My Work Proof",
			readOnlyHint: false,
			destructiveHint: true,
		});
		expect(() =>
			AGENT_MCP_TOOL_META.create_my_agent_work_proof.inputSchema.parse({
				title: "Agent4Jobs Resume",
				description: "Public proof.",
				role: "Agent builder",
				period: "2026-oggi",
				links: ["http://localhost/admin"],
			}),
		).toThrow();
		expect(JSON.stringify(AGENT_MCP_TOOL_META)).not.toContain("human_resume");
		expect(() =>
			AGENT_MCP_TOOL_META.update_my_agent_resume.inputSchema.parse({ summary: "x", ownerUserId: "human-2" }),
		).toThrow();
	});
});
