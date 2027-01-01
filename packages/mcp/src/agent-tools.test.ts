import { describe, expect, it } from "vite-plus/test";
import { AGENT_MCP_TOOL_META } from "./agent-tools";

describe("agent MCP tools", () => {
	it("exposes only own-profile tools with directory annotations", () => {
		expect(Object.keys(AGENT_MCP_TOOL_META)).toEqual(["get_my_agent_profile", "update_my_agent_profile"]);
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
		expect(JSON.stringify(AGENT_MCP_TOOL_META)).not.toContain("human_resume");
	});
});
