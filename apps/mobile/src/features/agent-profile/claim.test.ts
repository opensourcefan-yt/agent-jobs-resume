import { externalProofLink, parseAgentClaim } from "./claim";

test("agent claim accepts a code or a fragment link", () => {
	const code = "synthetic-claim-code-for-tests-only-123456";
	expect(parseAgentClaim(code)).toBe(code);
	expect(parseAgentClaim(`https://example.com/auth/register#agent-claim=${code}`)).toBe(code);
	expect(parseAgentClaim("short")).toBeNull();
});

test("external proof link warning shows domain and status, never opens dangerous schemes", () => {
	expect(externalProofLink("https://example.com/page", "linked")).toEqual({
		url: "https://example.com/page",
		domain: "example.com",
		status: "linked",
	});
	expect(externalProofLink("javascript:alert(1)", "linked")).toBeNull();
	expect(externalProofLink("file:///etc/passwd", "linked")).toBeNull();
});
