import type { Ratelimiter } from "@orpc/experimental-ratelimit";
import { createRatelimitMiddleware } from "@orpc/experimental-ratelimit";
import { ORPCError } from "@orpc/server";
import { env } from "@reactive-resume/env/server";
import { rateLimitConfig } from "@reactive-resume/utils/rate-limit";
import { createRateLimiter } from "../../redis";

const isRateLimitEnabled = process.env.NODE_ENV === "production" && !env.FLAG_DISABLE_API_RATE_LIMIT;

type ContextWithHeaders = {
	reqHeaders?: Headers;
	user?: { id: string } | null;
	trustedClient?: string;
};

export function getClientKey(trustedClient?: string): string {
	return `ip:${trustedClient?.trim() || "unknown"}`;
}

function getUserKey(context: ContextWithHeaders): string {
	return context.user?.id ?? "anon";
}

function getInputKeyPart(input: unknown): string {
	if (!input || typeof input !== "object") return "no-input";

	const inputRecord = input as Record<string, unknown>;

	const fields = ["resumeId", "threadId", "conversationId", "messageId", "fileId", "id"] as const;
	for (const field of fields) {
		const value = inputRecord[field];
		if (typeof value !== "string") continue;

		const trimmedValue = value.trim();
		if (trimmedValue) return `${field}:${trimmedValue}`;
	}

	const username = inputRecord.username;
	const slug = inputRecord.slug;

	if (typeof username === "string" && typeof slug === "string") return `${username}:${slug}`;

	return "no-id";
}

const resumePasswordLimiter = createRateLimiter("resumePasswordLimiter", rateLimitConfig.orpc.resumePassword);
const pdfLimiter = createRateLimiter("pdfLimiter", rateLimitConfig.orpc.pdfExport);
const resumeDownloadLimiter = createRateLimiter("resumeDownloadLimiter", rateLimitConfig.orpc.pdfExport);
const aiLimiter = createRateLimiter("aiLimiter", rateLimitConfig.orpc.aiRequest);
const aiVoiceLimiter = createRateLimiter("aiVoiceLimiter", rateLimitConfig.orpc.aiRequest);
const storageUploadLimiter = createRateLimiter("storageUploadLimiter", rateLimitConfig.orpc.storageUpload);
const storageDeleteLimiter = createRateLimiter("storageDeleteLimiter", rateLimitConfig.orpc.storageDelete);
const resumeMutationLimiter = createRateLimiter("resumeMutationLimiter", rateLimitConfig.orpc.resumeMutations);
const resumeUpdatesLimiter = createRateLimiter("resumeUpdatesLimiter", rateLimitConfig.orpc.resumeUpdates);
const resumeUpdatesUserLimiter = createRateLimiter("resumeUpdatesUserLimiter", rateLimitConfig.orpc.resumeUpdatesUser);
const accountLimiter = createRateLimiter("accountLimiter", {
	maxRequests: rateLimitConfig.betterAuth.global.max,
	window: rateLimitConfig.betterAuth.global.window * 1000,
});
const disabledLimiter = {
	// oxlint-disable-next-line require-await -- The limiter contract returns a Promise even when rate limiting is disabled.
	limit: async () => ({
		success: true,
		remaining: Number.POSITIVE_INFINITY,
		reset: Date.now(),
	}),
};

const productionLimiter = (limiter: Ratelimiter) => (isRateLimitEnabled ? limiter : disabledLimiter);

export const accountRateLimit = createRatelimitMiddleware<ContextWithHeaders, unknown>({
	limiter: productionLimiter(accountLimiter),
	key: ({ context }) => `account:${getUserKey(context)}`,
});

type ResumePasswordAttempt = { resumeId: string; trustedClient?: string | undefined };

const resumePasswordKey = (input: ResumePasswordAttempt) =>
	`resume-password:${input.resumeId}:${getClientKey(input.trustedClient)}`;

/** Spends a try from the budget the API's verify call uses, so a web page's password form gets no extra guesses. */
export async function consumeResumePasswordLimit(input: ResumePasswordAttempt): Promise<boolean> {
	return (await productionLimiter(resumePasswordLimiter).limit(resumePasswordKey(input))).success;
}

export const pdfExportRateLimit = createRatelimitMiddleware<ContextWithHeaders, { id: string }>({
	limiter: productionLimiter(pdfLimiter),
	key: ({ context }, input) => `pdf-export:${getUserKey(context)}:${input.id}`,
});

// Each document has its own small budget; this one bounds an account rendering many documents.
const pdfAccountLimiter = createRateLimiter("pdfAccountLimiter", { maxRequests: 30, window: 60 * 1000 });

// Previews render on every settled edit, so they get an account budget of their own instead of the export one.
const pdfRenderLimiter = createRateLimiter("pdfRenderLimiter", { maxRequests: 60, window: 60 * 1000 });

export const pdfRenderRateLimit = createRatelimitMiddleware<ContextWithHeaders, unknown>({
	limiter: productionLimiter(pdfRenderLimiter),
	key: ({ context }) => `pdf-render:${getUserKey(context)}`,
});

/** Shared by REST exports and signed download links, at the actual rendering boundary. */
export async function consumePdfExportLimit(input: { id: string; userId: string; resHeaders?: Headers }) {
	const account = await productionLimiter(pdfAccountLimiter).limit(`pdf-export-account:${input.userId}`);
	const document = await productionLimiter(pdfLimiter).limit(`pdf-export:${input.userId}:${input.id}`);
	const result = account.success ? document : account;
	const reset = result.reset ?? Date.now() + 60_000;
	input.resHeaders?.set("ratelimit-remaining", String(result.remaining));
	input.resHeaders?.set("ratelimit-reset", String(reset));
	if (!result.success) {
		input.resHeaders?.set("retry-after", String(Math.max(1, Math.ceil((reset - Date.now()) / 1000))));
		throw new ORPCError("TOO_MANY_REQUESTS", { data: { reset } });
	}
}

export const resumeDownloadRateLimit = createRatelimitMiddleware<
	ContextWithHeaders,
	{ username: string; slug: string }
>({
	limiter: productionLimiter(resumeDownloadLimiter),
	key: ({ context }, input) =>
		`resume-download:${input.username}:${input.slug}:${getUserKey(context)}:${getClientKey(context.trustedClient)}`,
});

// Per account, not per document or thread: each new ID would otherwise get a fresh budget, and server-managed AI is
// paid for by the operator.
export const aiRequestRateLimit = createRatelimitMiddleware<ContextWithHeaders, unknown>({
	limiter: productionLimiter(aiLimiter),
	key: ({ context }) => `ai-request:${getUserKey(context)}`,
});

// Voice practice transcribes and speaks every turn, so it has its own account budget beside the chat's.
export const aiVoiceRateLimit = createRatelimitMiddleware<ContextWithHeaders, unknown>({
	limiter: productionLimiter(aiVoiceLimiter),
	key: ({ context }) => `ai-voice:${getUserKey(context)}`,
});

export const storageUploadRateLimit = createRatelimitMiddleware<ContextWithHeaders, unknown>({
	limiter: productionLimiter(storageUploadLimiter),
	key: ({ context }) => `storage-upload:${getUserKey(context)}`,
});

// Per account: spellings of one filename (`a.jpg`, `/a.jpg`, `//a.jpg`) name the same file but would each get a budget.
export const storageDeleteRateLimit = createRatelimitMiddleware<ContextWithHeaders, { filename: string }>({
	limiter: productionLimiter(storageDeleteLimiter),
	key: ({ context }) => `storage-delete:${getUserKey(context)}`,
});

export const resumeMutationRateLimit = createRatelimitMiddleware<ContextWithHeaders, unknown>({
	limiter: productionLimiter(resumeMutationLimiter),
	key: ({ context }, input) => `resume-mutation:${getUserKey(context)}:${getInputKeyPart(input)}`,
});

const pdfAnalysisLimiter = createRateLimiter("pdfAnalysisLimiter", rateLimitConfig.orpc.pdfExport);
export const pdfAnalysisRateLimit = createRatelimitMiddleware<ContextWithHeaders, unknown>({
	limiter: productionLimiter(pdfAnalysisLimiter),
	key: ({ context }) => `pdf-analysis:${getClientKey(context.trustedClient)}`,
});

export const resumeUpdatesRateLimit = createRatelimitMiddleware<ContextWithHeaders, { id: string }>({
	limiter: productionLimiter(resumeUpdatesLimiter),
	key: ({ context }, input) => `resume-updates:${getUserKey(context)}:${input.id}`,
});

export const resumeUpdatesUserRateLimit = createRatelimitMiddleware<ContextWithHeaders, unknown>({
	limiter: productionLimiter(resumeUpdatesUserLimiter),
	key: ({ context }) => `resume-updates-user:${getUserKey(context)}`,
});

// Feedback pages are public: each visitor gets a budget for reading them and a smaller one for leaving comments.
const feedbackViewLimiter = createRateLimiter("feedbackViewLimiter", { maxRequests: 60, window: 60 * 1000 });
const feedbackCommentLimiter = createRateLimiter("feedbackCommentLimiter", { maxRequests: 10, window: 10 * 60 * 1000 });

export const feedbackViewRateLimit = createRatelimitMiddleware<ContextWithHeaders, unknown>({
	limiter: productionLimiter(feedbackViewLimiter),
	key: ({ context }) => `feedback-view:${getClientKey(context.trustedClient)}`,
});

export const feedbackCommentRateLimit = createRatelimitMiddleware<ContextWithHeaders, unknown>({
	limiter: productionLimiter(feedbackCommentLimiter),
	key: ({ context }) => `feedback-comment:${getClientKey(context.trustedClient)}`,
});

const agentRegistrationLimiter = createRateLimiter("agentRegistrationLimiter", rateLimitConfig.orpc.agentRegistration);

export const agentRegistrationRateLimit = createRatelimitMiddleware<ContextWithHeaders, unknown>({
	limiter: productionLimiter(agentRegistrationLimiter),
	key: ({ context }) => `agent-registration:${getClientKey(context.trustedClient)}`,
});

const agentClaimLimiter = createRateLimiter("agentClaimLimiter", rateLimitConfig.orpc.agentClaim);

export const agentClaimRateLimit = createRatelimitMiddleware<ContextWithHeaders, unknown>({
	limiter: productionLimiter(agentClaimLimiter),
	key: ({ context }) => `agent-claim:${getUserKey(context)}:${getClientKey(context.trustedClient)}`,
});

const agentCredentialLimiter = createRateLimiter("agentCredentialLimiter", rateLimitConfig.orpc.agentCredential);

export const agentCredentialRateLimit = createRatelimitMiddleware<ContextWithHeaders, unknown>({
	limiter: productionLimiter(agentCredentialLimiter),
	key: ({ context }) => {
		const raw =
			context.reqHeaders?.get("x-agent-key") ??
			context.reqHeaders?.get("authorization")?.replace(/^Bearer\s+/i, "") ??
			"";
		const credentialId = /^agk_([A-Za-z0-9_-]{8,128})\./.exec(raw)?.[1] ?? "invalid";
		return credentialId === "invalid"
			? `agent-credential:invalid:${getClientKey(context.trustedClient)}`
			: `agent-credential:${credentialId}`;
	},
});

const agentProofReviewLimiter = createRateLimiter("agentProofReviewLimiter", {
	maxRequests: 60,
	window: 10 * 60 * 1000,
});
export const agentProofReviewRateLimit = createRatelimitMiddleware<ContextWithHeaders, unknown>({
	limiter: productionLimiter(agentProofReviewLimiter),
	key: ({ context }) => `agent-proof-review:${getUserKey(context)}:${getClientKey(context.trustedClient)}`,
});

const agentPublicPageLimiter = createRateLimiter("agentPublicPageLimiter", rateLimitConfig.orpc.agentPublicPage);
export const agentPublicPageRateLimit = createRatelimitMiddleware<ContextWithHeaders, { handle?: string }>({
	limiter: productionLimiter(agentPublicPageLimiter),
	key: ({ context }, input) => `agent-public:${getClientKey(context.trustedClient)}:${input?.handle ?? "page"}`,
});

const agentPublicPageIpLimiter = createRateLimiter("agentPublicPageIpLimiter", {
	maxRequests: 600,
	window: 60 * 1000,
});
export const agentPublicPageIpRateLimit = createRatelimitMiddleware<ContextWithHeaders, unknown>({
	limiter: productionLimiter(agentPublicPageIpLimiter),
	key: ({ context }) => `agent-public-ip:${getClientKey(context.trustedClient)}`,
});

/** The server-rendered public agent page spends from the same budgets as the public API read. */
export async function consumeAgentPublicPageLimit(handle: string, trustedClient?: string): Promise<boolean> {
	const perHandle = await productionLimiter(agentPublicPageLimiter).limit(
		`agent-public:${getClientKey(trustedClient)}:${handle}`,
	);
	if (!perHandle.success) return false;
	return (await productionLimiter(agentPublicPageIpLimiter).limit(`agent-public-ip:${getClientKey(trustedClient)}`))
		.success;
}

const agentReportLimiter = createRateLimiter("agentReportLimiter", rateLimitConfig.orpc.agentReport);
export const agentReportRateLimit = createRatelimitMiddleware<ContextWithHeaders, { handle?: string }>({
	limiter: productionLimiter(agentReportLimiter),
	key: ({ context }, input) => `agent-report:${getClientKey(context.trustedClient)}:${input?.handle ?? "page"}`,
});

export async function consumeAgentReportLimit(handle: string, trustedClient: string): Promise<boolean> {
	if (process.env.NODE_ENV !== "production" || env.FLAG_DISABLE_API_RATE_LIMIT) return true;
	const result = await agentReportLimiter.limit(`agent-report:${getClientKey(trustedClient)}:${handle}`);
	return result.success;
}
