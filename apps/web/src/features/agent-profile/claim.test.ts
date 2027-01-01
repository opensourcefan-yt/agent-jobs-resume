import { describe, expect, it } from "vite-plus/test";
import { externalProofLink, parseAgentClaimHash } from "./claim";

describe("agent claim link", () => {
	it("reads the claim only from the fragment", () => {
		const code = "synthetic-claim-code-for-tests-only-123456";
		expect(parseAgentClaimHash(`#agent-claim=${code}`)).toBe(code);
		expect(parseAgentClaimHash("?agent-claim=synthetic-claim-code-for-tests-only-123456")).toBeNull();
		expect(parseAgentClaimHash("#agent-claim=short")).toBeNull();
	});
});

describe("external proof link warning", () => {
	it("shows the destination domain and proof status before leaving", () => {
		expect(externalProofLink("https://github.com/opensourcefan-yt/agent-jobs-resume", "verified")).toEqual({
			url: "https://github.com/opensourcefan-yt/agent-jobs-resume",
			domain: "github.com",
			status: "verified",
		});
		expect(externalProofLink("javascript:alert(1)", "linked")).toBeNull();
		expect(externalProofLink("https://user:pass@example.com/", "linked")).toBeNull();
	});
});
