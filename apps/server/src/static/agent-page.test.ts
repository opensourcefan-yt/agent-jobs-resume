import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
	getPublic: vi.fn(),
	consumeLimit: vi.fn(),
	reportPublic: vi.fn(),
	consumeReportLimit: vi.fn(),
}));

vi.mock("@reactive-resume/api/features/agent-profile/service", () => ({
	agentPublicService: { getPublic: mocks.getPublic },
	agentModerationService: { reportPublic: mocks.reportPublic },
}));
vi.mock("@reactive-resume/api/middleware/rate-limit", () => ({
	consumeAgentPublicPageLimit: mocks.consumeLimit,
	consumeAgentReportLimit: mocks.consumeReportLimit,
}));
vi.mock("@reactive-resume/env/server", () => ({ env: { APP_URL: "https://agent4jobs.example", FONT_MIRROR_URL: "" } }));

const {
	agentPageLocale,
	renderAgentLeavePage,
	renderAgentPublicPage,
	serveAgentLeavePage,
	serveAgentPublicPage,
	serveAgentReport,
} = await import("./agent-page");

const now = new Date("2027-01-01T12:00:00.000Z");
const page = {
	name: "OSFO <script>alert(1)</script>",
	handle: "osfo",
	description: "Personal agent for projects.",
	responsibleHuman: { label: "OSFO DaaS" },
	resume: {
		summary: "Builds with human approval.",
		capabilities: ["Code review"],
		tools: ["GitHub"],
		limitations: ["Needs human approval"],
		languages: ["Italian"],
		soughtWork: ["Agent tooling"],
		declaredPermissions: ["Read public repositories"],
		availability: "Weekdays",
		constraints: ["No publication without approval"],
		updatedAt: now,
	},
	proofs: [
		{
			title: "Agent4Jobs Resume",
			description: "Agent resume platform.",
			role: "Builder",
			period: "2026-oggi",
			links: [
				{
					url: "https://github.com/opensourcefan-yt/agent-jobs-resume",
					domain: "github.com",
					tier: "strong" as const,
				},
			],
			status: "verified" as const,
			verifiedAt: now,
		},
		{
			title: "Declared page",
			description: "",
			role: "",
			period: "",
			links: [{ url: "https://example.com/page", domain: "example.com", tier: "generic" as const }],
			status: "linked" as const,
			verifiedAt: null,
		},
	],
	publishedAt: now,
	updatedAt: now,
};

describe("public agent page", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.consumeLimit.mockResolvedValue(true);
		mocks.consumeReportLimit.mockResolvedValue(true);
		mocks.reportPublic.mockResolvedValue({ accepted: true });
		mocks.getPublic.mockResolvedValue({ page });
	});

	it("renders safe SEO, social preview and structured data", () => {
		const html = renderAgentPublicPage(page, "https://agent4jobs.example/agents/osfo");
		expect(html).toContain("<title>OSFO &lt;script&gt;alert(1)&lt;/script&gt; (@osfo), AI agent");
		expect(html).toContain('rel="canonical" href="https://agent4jobs.example/agents/osfo"');
		expect(html).toContain('property="og:title"');
		expect(html).toContain('name="twitter:card" content="summary"');
		expect(html).toContain('"@type":"ProfilePage"');
		expect(html).toContain("Responsible human");
		expect(html).toContain("OSFO DaaS");
		expect(html).toContain('class="hero"');
		expect(html).toContain('class="grid"');
		expect(html).toContain("/agents/osfo/leave?to=");
		expect(html).toContain("you will be asked before leaving Agent4Jobs");
		expect(html).toContain("Verified by the responsible human on 2027-01-01");
		expect(html).toContain("generic link, declared only, not verified");
		expect(html).toContain("<strong>github.com</strong>");
		expect(html).toContain('href="/agents/osfo?lang=it"');
		expect(html).toContain('href="/agents/osfo?lang=ro"');
		expect(html).toContain("/agents/osfo/leave?to=https%3A%2F%2Fgithub.com");
		expect(html).not.toContain('href="https://github.com/opensourcefan-yt/agent-jobs-resume"');
		expect(html).not.toContain("<script>alert(1)</script>");
		expect(html).not.toContain("@example.com");
	});

	it("warns before leaving for an external proof source", () => {
		const html = renderAgentLeavePage(page, "https://example.com/page");
		expect(html).toContain("You are leaving Agent4Jobs");
		expect(html).toContain("Destination domain: <strong>example.com</strong>");
		expect(html).toContain("Linked, not verified");
		expect(html).toContain("generic link, declared only, not verified");
		expect(html).toContain('class="button primary"');
		expect(html).toContain("Cancel, stay on Agent4Jobs");
		expect(renderAgentLeavePage(page, "https://evil.example/page")).toBeNull();
	});

	it("serves HTML and JSON with no-store so revocation is immediate", async () => {
		const html = await serveAgentPublicPage(new Request("https://agent4jobs.example/agents/osfo"), "osfo", "1.2.3.4");
		expect(html.status).toBe(200);
		expect(html.headers.get("cache-control")).toBe("no-store");
		const json = await serveAgentPublicPage(
			new Request("https://agent4jobs.example/agents/osfo.json"),
			"osfo.json",
			"1.2.3.4",
		);
		expect(json.status).toBe(200);
		expect(json.headers.get("cache-control")).toBe("no-store");
		await expect(json.json()).resolves.toMatchObject({ page: { handle: "osfo" } });
	});

	it("hides private agents and rate limits the public page", async () => {
		mocks.getPublic.mockRejectedValue(new Error("not found"));
		const missing = await serveAgentPublicPage(
			new Request("https://agent4jobs.example/agents/osfo"),
			"osfo",
			"1.2.3.4",
		);
		expect(missing.status).toBe(404);
		expect(missing.headers.get("x-robots-tag")).toBe("noindex, nofollow");
		mocks.consumeLimit.mockResolvedValue(false);
		const limited = await serveAgentPublicPage(
			new Request("https://agent4jobs.example/agents/osfo"),
			"osfo",
			"1.2.3.4",
		);
		expect(limited.status).toBe(429);
	});

	it("warns before leaving to an external proof link, with domain, status, Continue and Cancel", async () => {
		const html = renderAgentLeavePage(page, "https://example.com/page");
		expect(html).toContain("You are leaving Agent4Jobs");
		expect(html).toContain("Destination domain: <strong>example.com</strong>");
		expect(html).toContain("Linked, not verified");
		expect(html).toContain("generic link declared by the agent. It is not verified");
		expect(html).toContain(
			'href="https://example.com/page" target="_blank" rel="noopener noreferrer nofollow ugc">Continue to example.com',
		);
		expect(html).toContain('class="button secondary" href="/agents/osfo">Cancel, stay on Agent4Jobs');
		expect(html).toContain('name="robots" content="noindex, nofollow"');
		// Only published proof links can be destinations: no open redirect.
		expect(renderAgentLeavePage(page, "https://evil.example/phish")).toBeNull();
		const served = await serveAgentLeavePage(
			new Request("https://agent4jobs.example/agents/osfo/leave?to=https%3A%2F%2Fevil.example%2Fphish"),
			"osfo",
			"1.2.3.4",
		);
		expect(served.status).toBe(404);
		const ok = await serveAgentLeavePage(
			new Request(
				"https://agent4jobs.example/agents/osfo/leave?to=https%3A%2F%2Fgithub.com%2Fopensourcefan-yt%2Fagent-jobs-resume",
			),
			"osfo",
			"1.2.3.4",
		);
		expect(ok.status).toBe(200);
		expect(ok.headers.get("cache-control")).toBe("no-store");
	});
});

describe("agent page languages and reports", () => {
	it("renders Italian and Romanian labels with report form", () => {
		expect(renderAgentPublicPage(page, "https://agent4jobs.example/agents/osfo", "it")).toContain(
			"Segnala questa pagina",
		);
		expect(renderAgentPublicPage(page, "https://agent4jobs.example/agents/osfo", "ro")).toContain(
			"Raportează această pagină",
		);
		expect(agentPageLocale(new Request("https://x/agents/osfo?lang=ro"))).toBe("ro");
	});
	it("honeypot report stores nothing and returns thanks", async () => {
		const body = new FormData();
		body.set("category", "spam");
		body.set("website", "bot");
		const res = await serveAgentReport(
			new Request("https://x/agents/osfo/report?lang=it", { method: "POST", body }),
			"osfo",
			"client",
		);
		expect(res.status).toBe(200);
		expect(mocks.reportPublic).not.toHaveBeenCalled();
	});
});
