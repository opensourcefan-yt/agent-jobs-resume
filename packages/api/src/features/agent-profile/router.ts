import { publicProcedure } from "../../context";
import { agentProfileDto } from "../../dto/agent-profile";
import { agentRegistrationRateLimit } from "../../middleware/rate-limit";
import { agentProfileService } from "./service";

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
};
