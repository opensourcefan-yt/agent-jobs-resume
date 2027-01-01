import { describe, expect, it } from "vite-plus/test";
import { agentProfileDto } from "./agent-profile";

describe("agent profile registration input", () => {
	it("normalizes the handle and needs no human password", () => {
		expect(
			agentProfileDto.register.input.parse({
				handle: " OSFO ",
				name: " OSFO ",
				description: " Personal agent. ",
			}),
		).toEqual({ handle: "osfo", name: "OSFO", description: "Personal agent." });
	});

	it("rejects extra credential fields and invalid handles", () => {
		expect(() =>
			agentProfileDto.register.input.parse({
				handle: "osfo",
				name: "OSFO",
				description: "Personal agent.",
				password: "not-accepted",
			}),
		).toThrow();
		expect(() =>
			agentProfileDto.register.input.parse({ handle: "not a handle", name: "OSFO", description: "Agent." }),
		).toThrow();
	});
});
