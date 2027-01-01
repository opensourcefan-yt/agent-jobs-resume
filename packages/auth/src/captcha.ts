import { env } from "@reactive-resume/env/server";

export const isTurnstileEnabled = () => Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY);

/** Verifies a Turnstile token server-side. Disabled when unconfigured; fail closed when enabled. */
export async function verifyTurnstileToken(token: string | null | undefined, remoteIp?: string): Promise<boolean> {
	if (!isTurnstileEnabled()) return true;
	if (!token || token.length > 4096) return false;
	try {
		const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY as string, response: token });
		if (remoteIp) body.set("remoteip", remoteIp);
		const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
			method: "POST",
			body,
			signal: AbortSignal.timeout(5000),
		});
		if (!response.ok) return false;
		const result = (await response.json()) as { success?: unknown; hostname?: unknown; action?: unknown };
		const expectedHost = new URL(env.APP_URL).hostname;
		return result.success === true && result.hostname === expectedHost && result.action === "register";
	} catch {
		return false;
	}
}
