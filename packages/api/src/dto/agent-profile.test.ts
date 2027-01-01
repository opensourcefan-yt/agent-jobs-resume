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

describe("agent proof link safety", () => {
	it("accepts direct public evidence links", async () => {
		const { agentProofLinkSchema } = await import("./agent-profile");
		for (const link of [
			"https://github.com/opensourcefan-yt/agent-jobs-resume",
			"https://agent4jobs.mintlify.site/",
			"https://www.linkedin.com/in/david-one",
			"https://doi.org/10.1000/example",
			"https://example.com/some-page",
		])
			expect(agentProofLinkSchema.parse(link)).toBe(link);
	});

	it("blocks downloads, shorteners, redirects and lookalike domains", async () => {
		const { agentProofLinkSchema } = await import("./agent-profile");
		for (const link of [
			"https://example.com/setup.exe",
			"https://example.com/tool.sh",
			"https://example.com/app.apk",
			"https://example.com/archive.zip",
			"https://example.com/page.html.exe",
			"https://example.com/download%2Eexe",
			"https://bit.ly/abc123",
			"https://tinyurl.com/abc123",
			"https://t.co/abc123",
			"https://example.com/redirect?url=https://evil.example/",
			"https://example.com/page?next=https://evil.example/",
			"https://example.com/page?return_url=%2F%2Fevil.example",
			"https://github-login.example.com/",
			"https://secure-github.com/",
			"https://githb.com/opensourcefan-yt",
			"https://g1thub.com/opensourcefan-yt",
			"https://github.com.evil.example/",
			"https://xn--gthub-2ya.com/",
			"https://linkedin-verify.example.com/",
			"https://github.com/example/tool/releases/download/v1/tool",
			"https://example.com/page?next=evil.example/phish",
		])
			expect(() => agentProofLinkSchema.parse(link), link).toThrow();
	});

	it("blocks dangerous schemes, credentials, localhost and IP addresses", async () => {
		const { agentProofLinkSchema } = await import("./agent-profile");
		for (const link of [
			"javascript:alert(1)",
			"data:text/html,<script>alert(1)</script>",
			"file:///etc/passwd",
			"http://github.com/opensourcefan-yt/agent-jobs-resume",
			"https://user:pass@github.com/opensourcefan-yt",
			"https://localhost:3000/admin",
			"https://127.0.0.1/admin",
			"https://192.168.1.10/admin",
			"https://example.com/page?token=secret-value",
		])
			expect(() => agentProofLinkSchema.parse(link), link).toThrow();
	});
});
