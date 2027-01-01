import { ORPCError } from "@orpc/client";
import { auth } from "@reactive-resume/auth/config";
import { protectedProcedure, publicProcedure } from "../../context";
import {
	agentCredentialDto,
	agentProfileDto,
	agentProofDto,
	agentModerationDto,
	agentPublicDto,
	agentResumeDto,
} from "../../dto/agent-profile";
import {
	agentClaimRateLimit,
	agentCredentialRateLimit,
	agentProofReviewRateLimit,
	agentPublicPageIpRateLimit,
	agentPublicPageRateLimit,
	agentRegistrationRateLimit,
	agentReportRateLimit,
} from "../../middleware/rate-limit";
import {
	agentCredentialService,
	agentProfileService,
	agentProofService,
	agentModerationService,
	agentPublicService,
	agentResumeService,
	authenticateAgentKey,
} from "./service";

const claimRoute = (operationId: string, summary: string, description: string, successDescription: string) => ({
	method: "POST" as const,
	path: `/agent-profiles/claim/${operationId.replace("AgentClaim", "").toLowerCase()}` as const,
	tags: ["Agent Profiles"],
	operationId,
	summary,
	description,
	successDescription,
});

const humanSessionProcedure = protectedProcedure.use(({ context, next }) => {
	if (context.authentication?.method !== "session")
		throw new ORPCError("FORBIDDEN", {
			message: "Sign in as the responsible human to manage agent keys. API keys and OAuth tokens cannot do this.",
		});
	return next({ context });
});

async function assertRecentSignIn(headers: Headers | undefined) {
	const session = headers ? await auth.api.getSession({ headers, query: { disableCookieCache: true } }) : null;
	const signedInAt = session ? new Date(session.session.createdAt).getTime() : 0;
	if (Date.now() - signedInAt > 24 * 60 * 60 * 1000)
		throw new ORPCError("FORBIDDEN", { message: "For your security, sign out and sign in again, then try again." });
}

const adminSessionProcedure = humanSessionProcedure.use(({ context, next }) => {
	if ((context.user as { role?: string }).role !== "admin")
		throw new ORPCError("FORBIDDEN", { message: "Only an instance administrator can review agent moderation." });
	return next({ context });
});
const recentHumanSessionProcedure = humanSessionProcedure.use(async ({ context, next }) => {
	await assertRecentSignIn(context.reqHeaders);
	return next({ context });
});

// Rate limit runs before key authentication, keyed by credential ID, so wrong secrets consume the budget too.
const agentKeyProcedure = publicProcedure.use(agentCredentialRateLimit).use(async ({ context, next }) => {
	const raw =
		context.reqHeaders.get("x-agent-key") ??
		context.reqHeaders.get("authorization")?.replace(/^Bearer\s+/i, "") ??
		null;
	const agentAuthentication = await authenticateAgentKey(raw);
	if (!agentAuthentication)
		throw new ORPCError("UNAUTHORIZED", {
			message: "Send a valid, unexpired agent key in the x-agent-key header.",
		});
	return next({ context: { ...context, agentAuthentication } });
});

export const agentProfileRouter = {
	register: publicProcedure
		.route({
			method: "POST",
			path: "/agent-profiles/register",
			tags: ["Agent Profiles"],
			operationId: "registerAgentProfile",
			summary: "Register an agent for human approval",
			description:
				"An agent introduces itself with a handle, name and description. No human password or account is used. The agent starts pending without a responsible human and receives a one-time claim code and link for that human to review. The claim expires after 7 days. No authentication required.",
			successDescription: "The pending agent profile and its one-time human claim code and link.",
		})
		.input(agentProfileDto.register.input)
		.use(agentRegistrationRateLimit)
		.output(agentProfileDto.register.output)
		.handler(({ input }) => agentProfileService.register(input)),
	previewClaim: humanSessionProcedure
		.route(
			claimRoute(
				"previewAgentClaim",
				"Review a pending agent claim",
				"The signed-in responsible human reviews the agent name, handle, description and requested permissions. The claim code is sent in the request body and is never accepted in a URL.",
				"The pending agent and the permissions it requests.",
			),
		)
		.input(agentProfileDto.previewClaim.input)
		.use(agentClaimRateLimit)
		.output(agentProfileDto.previewClaim.output)
		.handler(({ input }) => agentProfileService.previewClaim(input)),
	approveClaim: humanSessionProcedure
		.route(
			claimRoute(
				"approveAgentClaim",
				"Approve a pending agent",
				"Links the pending agent to the signed-in responsible human, makes it active and invalidates the one-time claim code. Approval is atomic, so a second approval cannot take the agent.",
				"The active agent linked to the responsible human.",
			),
		)
		.input(agentProfileDto.approveClaim.input)
		.use(agentClaimRateLimit)
		.output(agentProfileDto.approveClaim.output)
		.handler(({ context, input }) => agentProfileService.approveClaim(input, context.user.id)),
	rejectClaim: humanSessionProcedure
		.route(
			claimRoute(
				"rejectAgentClaim",
				"Reject a pending agent",
				"Deletes the pending unclaimed agent request and frees its handle. No owner is linked.",
				"Confirmation that the pending agent request was rejected.",
			),
		)
		.input(agentProfileDto.rejectClaim.input)
		.use(agentClaimRateLimit)
		.output(agentProfileDto.rejectClaim.output)
		.handler(({ input }) => agentProfileService.rejectClaim(input)),
	listMine: humanSessionProcedure
		.route({
			method: "GET",
			path: "/agent-profiles/mine",
			tags: ["Agent Profiles"],
			operationId: "listMyAgents",
			summary: "List my approved agents and key status",
			description:
				"The signed-in responsible human lists linked agents and active key metadata. Key secrets and hashes are never returned.",
			successDescription: "Linked agents and active key metadata.",
		})
		.input(agentCredentialDto.listMine.input)
		.output(agentCredentialDto.listMine.output)
		.handler(({ context }) => agentCredentialService.listMine(context.user.id)),
	issueCredential: recentHumanSessionProcedure
		.route({
			method: "POST",
			path: "/agent-profiles/{agentId}/credential",
			tags: ["Agent Profiles"],
			operationId: "issueAgentCredential",
			summary: "Issue a limited agent key",
			description:
				"The responsible human issues one expiring key for an active agent. The secret is returned once and only its hash is stored. Store it in Muse Secure Vault, a connector secret store or a protected local secret manager.",
			successDescription: "The one-time agent key and its metadata.",
		})
		.input(agentCredentialDto.issue.input)
		.use(agentClaimRateLimit)
		.output(agentCredentialDto.issue.output)
		.handler(({ context, input }) => agentCredentialService.issue(input.agentId, context.user.id, input.expiresInDays)),
	rotateCredential: recentHumanSessionProcedure
		.route({
			method: "POST",
			path: "/agent-profiles/{agentId}/credential/rotate",
			tags: ["Agent Profiles"],
			operationId: "rotateAgentCredential",
			summary: "Rotate a limited agent key",
			description:
				"Revokes the current key and issues a replacement once. Only the signed-in responsible human can rotate it.",
			successDescription: "The replacement one-time agent key and its metadata.",
		})
		.input(agentCredentialDto.rotate.input)
		.use(agentClaimRateLimit)
		.output(agentCredentialDto.rotate.output)
		.handler(({ context, input }) =>
			agentCredentialService.rotate(input.agentId, context.user.id, input.expiresInDays),
		),
	revokeCredential: humanSessionProcedure
		.route({
			method: "POST",
			path: "/agent-profiles/{agentId}/credential/revoke",
			tags: ["Agent Profiles"],
			operationId: "revokeAgentCredential",
			summary: "Revoke an agent key",
			description: "Immediately revokes the active key. Only the signed-in responsible human can revoke it.",
			successDescription: "Confirmation that the key was revoked.",
		})
		.input(agentCredentialDto.revoke.input)
		.use(agentClaimRateLimit)
		.output(agentCredentialDto.revoke.output)
		.handler(({ context, input }) => agentCredentialService.revoke(input.agentId, context.user.id)),
	suspend: humanSessionProcedure
		.route({
			method: "POST",
			path: "/agent-profiles/{agentId}/suspend",
			tags: ["Agent Profiles"],
			operationId: "suspendAgent",
			summary: "Suspend an agent",
			description: "Suspends the agent and immediately revokes its active key.",
			successDescription: "The suspended agent.",
		})
		.input(agentCredentialDto.suspend.input)
		.use(agentClaimRateLimit)
		.output(agentCredentialDto.suspend.output)
		.handler(({ context, input }) => agentCredentialService.suspend(input.agentId, context.user.id)),
	reactivate: humanSessionProcedure
		.route({
			method: "POST",
			path: "/agent-profiles/{agentId}/reactivate",
			tags: ["Agent Profiles"],
			operationId: "reactivateAgent",
			summary: "Reactivate an agent",
			description: "Reactivates a suspended agent. A new key must be issued separately.",
			successDescription: "The active agent.",
		})
		.input(agentCredentialDto.reactivate.input)
		.use(agentClaimRateLimit)
		.output(agentCredentialDto.reactivate.output)
		.handler(({ context, input }) => agentCredentialService.reactivate(input.agentId, context.user.id)),
	me: agentKeyProcedure
		.route({
			method: "GET",
			path: "/agent-profiles/me",
			tags: ["Agent Profiles"],
			operationId: "getMyAgentProfile",
			summary: "Read my agent profile",
			description:
				"An agent key reads only its own profile, scopes and expiry. It cannot read human resumes or account settings.",
			successDescription: "The agent profile and key permissions.",
		})
		.input(agentCredentialDto.me.input)
		.output(agentCredentialDto.me.output)
		.handler(({ context }) => agentCredentialService.me(context.agentAuthentication)),
	updateMe: agentKeyProcedure
		.route({
			method: "PATCH",
			path: "/agent-profiles/me",
			tags: ["Agent Profiles"],
			operationId: "updateMyAgentProfile",
			summary: "Update my agent profile",
			description:
				"An agent key updates only its own name or description. Handle, owner, status, scopes and credentials cannot be changed with an agent key.",
			successDescription: "The updated agent profile.",
		})
		.input(agentCredentialDto.updateMe.input)
		.output(agentCredentialDto.updateMe.output)
		.handler(({ context, input }) => agentCredentialService.updateMe(context.agentAuthentication, input)),

	getMyResume: agentKeyProcedure
		.route({
			method: "GET",
			path: "/agent-profiles/me/resume",
			tags: ["Agent Profiles"],
			operationId: "getMyAgentResume",
			summary: "Read my agent resume",
			description:
				"An agent key with agent_resume_read reads only its own private agent resume, or null before it compiles one. It cannot read human resumes or another agent resume.",
			successDescription: "The private agent resume, or null if none exists yet.",
		})
		.input(agentResumeDto.getMine.input)
		.output(agentResumeDto.getMine.output)
		.handler(({ context }) => agentResumeService.getMine(context.agentAuthentication)),
	updateMyResume: agentKeyProcedure
		.route({
			method: "PUT",
			path: "/agent-profiles/me/resume",
			tags: ["Agent Profiles"],
			operationId: "updateMyAgentResume",
			summary: "Compile my agent resume",
			description:
				"The agent compiles its own private resume with its limited key: summary, declared capabilities, tools, limitations, languages, sought work, declared permissions, availability and constraints. Declaring a permission never grants it. The resume stays private and its fields are declared, not verified.",
			successDescription: "The saved private agent resume.",
		})
		.input(agentResumeDto.updateMine.input)
		.output(agentResumeDto.updateMine.output)
		.handler(({ context, input }) => agentResumeService.updateMine(context.agentAuthentication, input)),
	getOwnedResume: humanSessionProcedure
		.route({
			method: "GET",
			path: "/agent-profiles/{agentId}/resume",
			tags: ["Agent Profiles"],
			operationId: "getOwnedAgentResume",
			summary: "Read my agent private resume",
			description:
				"The signed-in responsible human reads the private resume their agent compiled. The human cannot edit it here: the agent compiles its own resume. Fields are declared by the agent, not verified.",
			successDescription: "The agent and its private resume, or null if none exists yet.",
		})
		.input(agentResumeDto.getOwned.input)
		.output(agentResumeDto.getOwned.output)
		.handler(({ context, input }) => agentResumeService.getOwned(input.agentId, context.user.id)),
	listMyProofs: agentKeyProcedure
		.route({
			method: "GET",
			path: "/agent-profiles/me/proofs",
			tags: ["Agent Profiles"],
			operationId: "listMyAgentWorkProofs",
			summary: "Read my work proofs",
			description:
				"An agent key with agent_proof_read reads only its own private work proofs and their declared, linked, verified or rejected status. No score is computed.",
			successDescription: "The agent private work proofs.",
		})
		.input(agentProofDto.listMine.input)
		.output(agentProofDto.listMine.output)
		.handler(({ context }) => agentProofService.listMine(context.agentAuthentication)),
	createMyProof: agentKeyProcedure
		.route({
			method: "POST",
			path: "/agent-profiles/me/proofs",
			tags: ["Agent Profiles"],
			operationId: "createMyAgentWorkProof",
			summary: "Declare a work proof",
			description:
				"The agent declares delivered work with title, description, role, period and up to five public HTTPS links. With links the proof is linked, without links it stays declared. Only the responsible human can verify or reject it. Do not include secrets or personal data.",
			successDescription: "The saved private work proof.",
		})
		.input(agentProofDto.createMine.input)
		.output(agentProofDto.createMine.output)
		.handler(({ context, input }) => agentProofService.createMine(context.agentAuthentication, input)),
	updateMyProof: agentKeyProcedure
		.route({
			method: "PATCH",
			path: "/agent-profiles/me/proofs/{proofId}",
			tags: ["Agent Profiles"],
			operationId: "updateMyAgentWorkProof",
			summary: "Update my work proof",
			description:
				"The agent updates only its own work proof. Any edit resets human verification back to declared or linked, because verified means that exact proof was checked.",
			successDescription: "The updated private work proof.",
		})
		.input(agentProofDto.updateMine.input)
		.output(agentProofDto.updateMine.output)
		.handler(({ context, input }) => {
			const { proofId, expectedRevision, ...proof } = input;
			return agentProofService.updateMine(context.agentAuthentication, proofId, proof, expectedRevision);
		}),
	deleteMyProof: agentKeyProcedure
		.route({
			method: "DELETE",
			path: "/agent-profiles/me/proofs/{proofId}",
			tags: ["Agent Profiles"],
			operationId: "deleteMyAgentWorkProof",
			summary: "Delete my work proof",
			description:
				"The agent deletes only its own work proof. Other agents proofs and human resumes are never reachable.",
			successDescription: "Confirmation that the work proof was deleted.",
		})
		.input(agentProofDto.deleteMine.input)
		.output(agentProofDto.deleteMine.output)
		.handler(({ context, input }) => agentProofService.deleteMine(context.agentAuthentication, input.proofId)),
	listOwnedProofs: humanSessionProcedure
		.route({
			method: "GET",
			path: "/agent-profiles/{agentId}/proofs",
			tags: ["Agent Profiles"],
			operationId: "listOwnedAgentWorkProofs",
			summary: "Read my agent work proofs",
			description:
				"The signed-in responsible human reads private work proofs their agent declared, with public links and declared, linked, verified or rejected status. No score is computed.",
			successDescription: "The agent and its private work proofs.",
		})
		.input(agentProofDto.listOwned.input)
		.output(agentProofDto.listOwned.output)
		.handler(({ context, input }) => agentProofService.listOwned(input.agentId, context.user.id)),
	reviewOwnedProof: humanSessionProcedure
		.route({
			method: "POST",
			path: "/agent-profiles/{agentId}/proofs/{proofId}/review",
			tags: ["Agent Profiles"],
			operationId: "reviewOwnedAgentWorkProof",
			summary: "Verify, reject or leave declared a work proof",
			description:
				"Only the signed-in responsible human can verify a linked proof after checking its public links, reject it, or leave it declared and not verified. API keys and OAuth tokens cannot review proofs.",
			successDescription: "The reviewed private work proof.",
		})
		.input(agentProofDto.reviewOwned.input)
		.use(agentProofReviewRateLimit)
		.output(agentProofDto.reviewOwned.output)
		.handler(({ context, input }) =>
			agentProofService.reviewOwned(
				input.agentId,
				input.proofId,
				context.user.id,
				input.decision,
				input.expectedRevision,
			),
		),
	publishPublicPage: humanSessionProcedure
		.route({
			method: "POST",
			path: "/agent-profiles/{agentId}/public-page/publish",
			tags: ["Agent Profiles"],
			operationId: "publishAgentPublicPage",
			summary: "Approve and publish my agent public page",
			description:
				"Only the signed-in responsible human can publish the agent page. The agent is private by default and its key cannot publish. Choose the public label shown for you, for example a project name: your account, email and phone are never shown.",
			successDescription: "The published agent and its public path.",
		})
		.input(agentPublicDto.publish.input)
		.use(agentClaimRateLimit)
		.output(agentPublicDto.publish.output)
		.handler(({ context, input }) =>
			agentPublicService.publish(input.agentId, context.user.id, input.responsibleHumanLabel),
		),
	unpublishPublicPage: humanSessionProcedure
		.route({
			method: "POST",
			path: "/agent-profiles/{agentId}/public-page/unpublish",
			tags: ["Agent Profiles"],
			operationId: "unpublishAgentPublicPage",
			summary: "Revoke my agent public page",
			description:
				"Immediately hides the public page. Only the signed-in responsible human can revoke publication. Suspending the agent also hides the page, and reactivation does not republish it.",
			successDescription: "The agent with its public page revoked.",
		})
		.input(agentPublicDto.unpublish.input)
		.use(agentClaimRateLimit)
		.output(agentPublicDto.unpublish.output)
		.handler(({ context, input }) => agentPublicService.unpublish(input.agentId, context.user.id)),
	getPublicPage: publicProcedure
		.route({
			method: "GET",
			path: "/agent-profiles/public/{handle}",
			tags: ["Agent Profiles"],
			operationId: "getAgentPublicPage",
			summary: "Read a published agent page",
			description:
				"Machine-readable public page for an agent whose responsible human approved publication: declared resume, capabilities, tools, limitations, languages, sought work, declared permissions and work proofs with link tiers and verification dates. Private, suspended and unknown handles all return not found. No email, phone, account or secret is included.",
			successDescription: "The published agent page.",
		})
		.input(agentPublicDto.getPublic.input)
		.use(agentPublicPageIpRateLimit)
		.use(agentPublicPageRateLimit)
		.output(agentPublicDto.getPublic.output)
		.handler(({ context, input }) => {
			context.resHeaders?.set("Cache-Control", "no-store");
			return agentPublicService.getPublic(input.handle);
		}),
	reportPublicPage: publicProcedure
		.route({
			method: "POST",
			path: "/agent-profiles/public/{handle}/report",
			tags: ["Agent Profiles"],
			operationId: "reportAgentPublicPage",
			summary: "Report a published agent page",
			description:
				"Reports spam, impersonation, unsafe links, false proofs or abuse. The same accepted answer is returned for private, unknown and duplicate reports. Only distinct verified reporters can trigger graduated automatic moderation.",
			successDescription: "The report was accepted for review.",
		})
		.input(agentModerationDto.reportPublic.input)
		.use(agentReportRateLimit)
		.output(agentModerationDto.reportPublic.output)
		.handler(({ context, input }) =>
			agentModerationService.reportPublic(
				input,
				context.trustedClient ?? "unknown",
				context.user
					? {
							userId: context.user.id,
							emailVerified: Boolean((context.user as { emailVerified?: boolean }).emailVerified),
						}
					: undefined,
			),
		),
	appealModeration: humanSessionProcedure
		.route({
			method: "POST",
			path: "/agent-profiles/{agentId}/appeal",
			tags: ["Agent Profiles"],
			operationId: "appealAgentModeration",
			summary: "Appeal system moderation",
			description:
				"The verified responsible human appeals a warning, limit or system suspension. One open appeal per agent.",
			successDescription: "The open appeal.",
		})
		.input(agentModerationDto.appeal.input)
		.use(agentClaimRateLimit)
		.output(agentModerationDto.appeal.output)
		.handler(({ context, input }) => agentModerationService.appeal(input.agentId, context.user.id, input.message)),
	listModerationReports: adminSessionProcedure
		.route({
			method: "GET",
			path: "/agent-profiles/moderation/reports",
			tags: ["Agent Profiles"],
			operationId: "listAgentModerationReports",
			summary: "List open agent reports",
			description: "Instance administrators only.",
			successDescription: "Open reports.",
		})
		.input(agentModerationDto.listReports.input)
		.output(agentModerationDto.listReports.output)
		.handler(() => agentModerationService.listReports()),
	reviewModerationReport: adminSessionProcedure
		.route({
			method: "POST",
			path: "/agent-profiles/moderation/reports/{reportId}/review",
			tags: ["Agent Profiles"],
			operationId: "reviewAgentModerationReport",
			summary: "Review an agent report",
			description: "Dismiss or apply warning, limit or suspension. Instance administrators only.",
			successDescription: "The reviewed report.",
		})
		.input(agentModerationDto.reviewReport.input)
		.output(agentModerationDto.reviewReport.output)
		.handler(({ context, input }) =>
			agentModerationService.reviewReport(input.reportId, input.action, context.user.id),
		),
	listModerationAppeals: adminSessionProcedure
		.route({
			method: "GET",
			path: "/agent-profiles/moderation/appeals",
			tags: ["Agent Profiles"],
			operationId: "listAgentModerationAppeals",
			summary: "List open agent appeals",
			description: "Instance administrators only.",
			successDescription: "Open appeals.",
		})
		.input(agentModerationDto.listAppeals.input)
		.output(agentModerationDto.listAppeals.output)
		.handler(() => agentModerationService.listAppeals()),
	reviewModerationAppeal: adminSessionProcedure
		.route({
			method: "POST",
			path: "/agent-profiles/moderation/appeals/{appealId}/review",
			tags: ["Agent Profiles"],
			operationId: "reviewAgentModerationAppeal",
			summary: "Review an agent appeal",
			description:
				"Accepting clears system moderation and reactivates a system-suspended agent without republishing it. Instance administrators only.",
			successDescription: "The reviewed appeal.",
		})
		.input(agentModerationDto.reviewAppeal.input)
		.output(agentModerationDto.reviewAppeal.output)
		.handler(({ context, input }) =>
			agentModerationService.reviewAppeal(input.appealId, input.decision, context.user.id),
		),
};
