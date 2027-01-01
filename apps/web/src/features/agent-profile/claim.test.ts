import { describe, expect, it } from "vite-plus/test";
import { parseAgentClaimHash } from "./claim";

describe("agent claim link", () => {
	it("reads the claim only from the fragment", () => {
		const code = "synthetic-claim-code-for-tests-only-123456";
		expect(parseAgentClaimHash(`#agent-claim=${code}`)).toBe(code);
		expect(parseAgentClaimHash("?agent-claim=synthetic-claim-code-for-tests-only-123456")).toBeNull();
		expect(parseAgentClaimHash("#agent-claim=short")).toBeNull();
	});
});
