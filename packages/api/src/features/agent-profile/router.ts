import { protectedProcedure, publicProcedure } from "../../context";
import { agentProfileDto } from "../../dto/agent-profile";
import { agentClaimRateLimit, agentRegistrationRateLimit } from "../../middleware/rate-limit";
import { agentProfileService } from "./service";

const claimRoute = (operationId: string, summary: string, description: string, successDescription: string) => ({
	method: "POST" as const,
	path: `/agent-profiles/claim/${operationId.replace("AgentClaim", "").toLowerCase()}` as const,
	tags: ["Agent Profiles"],
	operationId,
	summary,
	description,
	successDescription,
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
	previewClaim: protectedProcedure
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
	approveClaim: protectedProcedure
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
	rejectClaim: protectedProcedure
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
};
