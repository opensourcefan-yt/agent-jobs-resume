import { resolveAuthenticationFromRequestHeaders } from "@reactive-resume/api/context";
import { authenticateAgentKey } from "@reactive-resume/api/features/agent-profile/service";

export class AuthError extends Error {
	constructor() {
		super("Unauthorized");
	}
}

export async function authenticateRequest(request: Request) {
	const headers = new Headers(request.headers);
	headers.delete("cookie");
	const rawAgentKey = headers.get("x-agent-key") ?? headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? null;
	if (rawAgentKey?.startsWith("agk_")) {
		const agentAuthentication = await authenticateAgentKey(rawAgentKey);
		if (agentAuthentication) return { kind: "agent" as const, agentAuthentication };
		throw new AuthError();
	}
	const authentication = await resolveAuthenticationFromRequestHeaders(headers);
	if (authentication) return { kind: "human" as const, authentication };
	throw new AuthError();
}
