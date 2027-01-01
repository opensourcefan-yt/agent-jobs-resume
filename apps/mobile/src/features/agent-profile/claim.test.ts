import { parseAgentClaim } from "./claim";

test("agent claim accepts a code or a fragment link", () => {
	const code = "synthetic-claim-code-for-tests-only-123456";
	expect(parseAgentClaim(code)).toBe(code);
	expect(parseAgentClaim(`https://example.com/auth/register#agent-claim=${code}`)).toBe(code);
	expect(parseAgentClaim("short")).toBeNull();
});
