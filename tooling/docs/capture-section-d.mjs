#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { appendFileSync, copyFileSync, mkdtempSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

// Section D: remaining unchanged career / adding-an-application / native-mobile guide images.
// Local only. Writes *.agent4jobs-candidate.* beside originals; review, then promote deliberately.
// Fictional account/data only. AI scenes use a local OpenAI-compatible stub (below) so the real
// UI renders proposal states without sending anything to a real provider.
// Blocked (no candidate written): native-posting-capture, native-posting-clipped,
// native-job-quick-capture, native-job-date-picker (native app screens, no device here);
// employer-form-prototype (unreferenced prototype, no current route);
// coach-web-recovery (needs a rejected key response from a real search provider,
// server-side, not mockable from the browser); coming-up-offer-read-error (offers
// read is inside the Today batch; a client mock breaks all of Today).
// Usage: node tooling/docs/capture-section-d.mjs --base-url http://localhost:3000 [scene ...]
const root = resolve(import.meta.dirname, "../..");
const baseArg = process.argv.indexOf("--base-url");
const baseURL = (baseArg >= 0 ? process.argv[baseArg + 1] : process.env.DOCS_CAPTURE_BASE_URL)?.replace(/\/$/, "");
if (!baseURL) throw new Error("Pass --base-url http://localhost:<port>");
const wanted = process.argv.slice(2).filter((a) => !a.startsWith("--") && a !== baseURL);
const suffix = process.env.DOCS_CAPTURE_SUFFIX ?? Date.now().toString(36);
const stubLog = process.env.DOCS_CAPTURE_STUB_LOG;

// --- Local AI stub: answers the provider test and returns canned fictional content. ---
function stubContent(prompt) {
	if (/single character: 1/.test(prompt)) return "1";
	if (prompt.includes("Check the posting's requirements")) {
		const gap = prompt.includes("Fictional Cedar");
		const req = (text, status, evidence) => ({ text, origin: "posting", status, evidence, factIds: [] });
		return JSON.stringify(
			gap
				? {
						headline: "A relevant role, with one question to resolve",
						summary: "Each requirement from the posting, checked against your Knowledge.",
						requirements: [req("Enterprise onboarding", "missing", "Your Knowledge doesn't say this yet.")],
						checks: [],
						ask: null,
						factIds: [],
					}
				: {
						headline: "Seven of ten requirements have evidence",
						summary: "Supported requirements quote your Knowledge; gaps are missing evidence, not missing ability.",
						requirements: [
							req("Design systems at scale", "supported", "Supported: design system used by six product teams."),
							req("Research with customers", "supported", "Supported: more than 40 customer interviews a year."),
							req("Measurable product outcomes", "supported", "Supported: lifted activation from 41% to 58%."),
							req(
								"Five or more years in product design",
								"supported",
								"Supported: seven years across Northwind Labs and Harbour Studio.",
							),
							req("Accessibility", "partial", "Partly supported: in Skills only."),
							req("Experience in a regulated industry", "missing", "No evidence yet in your Knowledge."),
							req("Payments experience", "supported", "Supported: checkout and invoicing for 30 retail clients."),
							req("Products for business customers", "supported", "Supported: seven years in business software."),
							req("Mentoring other designers", "missing", "No evidence yet in your Knowledge."),
							req("Motion design", "missing", "No evidence yet in your Knowledge."),
						],
						checks: [
							{ label: "Pay", met: true, text: "Meets your minimum." },
							{ label: "Office days", met: null, text: "The posting doesn't say." },
							{ label: "Location", met: false, text: "Not in your preferred locations." },
						],
						ask: { person: "", text: "How is accessibility work shared across the team?" },
						factIds: [],
					},
		);
	}
	if (prompt.includes("Give feedback on the user's practice answer"))
		return JSON.stringify({
			title: "Clear recovery, documented handoff",
			works: "You name your part and the handoff in one line.",
			strengthen: "Add what changed for the customer afterwards.",
			opening: "I restored fictional service by coordinating the response and documenting the handoff.",
			note: "Keep evidence accurate",
			factIds: [],
		});
	if (prompt.includes("Write the user's answer to the application form question"))
		return JSON.stringify({
			text: prompt.includes("Why do you want this role")
				? "I want to build accessible tools, and I wrote a setup checklist and reviewed it with support to make onboarding clearer."
				: "I led the checkout audit and fixed 48 issues.",
			factIds: [],
			note: null,
		});
	if (/cover letter/i.test(prompt) && prompt.includes("Fictional Cedar"))
		return "Dear Fictional Cedar team,\n\nI am applying for the Product engineer role. I wrote a setup checklist and reviewed it with support to make onboarding clearer, and I build accessible tools.\n\nKind regards,\nAlex Morgan";
	if (!prompt.includes("Yes, I have") && /accessibility/i.test(prompt) && /question/i.test(prompt))
		return "The posting mentions accessibility. Have you done accessibility work?";
	if (prompt.includes("Yes, I have") && !prompt.includes("Tighten the first summary paragraph")) {
		const at = prompt.indexOf("Fictional Cedar");
		const around = at > 0 ? prompt.slice(Math.max(0, at - 800), at + 800) : prompt;
		const id = around.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/)?.[0];
		return id
			? `[Practice in Fictional Cedar's workspace](/dashboard/applications/${id}/practice)`
			: "Practice in Fictional Cedar's workspace from its application page.";
	}
	return "Here is a fictional draft based only on what you shared. Review it before using it.";
}
const stub = createServer((req, res) => {
	let body = "";
	req.on("data", (c) => (body += c));
	req.on("end", () => {
		if (stubLog) appendFileSync(stubLog, `\n=== ${req.method} ${req.url}\n${body.slice(0, 200000)}\n`);
		let parsed = {};
		try {
			parsed = JSON.parse(body);
		} catch {}
		const prompt = JSON.stringify(parsed.messages ?? parsed.input ?? "");
		const content = stubContent(prompt);
		const toolNames = (parsed.tools ?? []).map((t) => (t.function ?? t).name);
		const hasToolResult = (parsed.messages ?? []).some((m) => m.role === "tool");
		let toolCall = null;
		if (!hasToolResult && toolNames.includes("ask_user_question") && prompt.includes("Ask me a question first"))
			toolCall = {
				name: "ask_user_question",
				args: {
					question: "The posting mentions accessibility. Have you done accessibility work?",
					choices: ["Yes, I have", "No, skip it"],
				},
			};
		if (!hasToolResult && toolNames.includes("save_story") && prompt.includes("onboarding story")) {
			const checklistAt = prompt.indexOf("setup checklist");
			const before = checklistAt > 0 ? prompt.slice(Math.max(0, checklistAt - 600), checklistAt) : prompt;
			const ids = [...before.matchAll(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g)].map(
				(m) => m[0],
			);
			toolCall = {
				name: "save_story",
				args: {
					title: "Improving customer onboarding",
					situation: "New customers needed clearer setup guidance.",
					task: "Make onboarding easier to follow.",
					action: "I wrote a setup checklist and reviewed it with support.",
					result: "",
					reflection: "Involve support early.",
					factIds: ids.slice(-1),
					tags: ["onboarding"],
				},
			};
		}
		if (toolNames.includes("propose_edits")) {
			const toolResults = (parsed.messages ?? []).filter((m) => m.role === "tool").length;
			if (!hasToolResult) toolCall = { name: "read_resume", args: {} };
			else if (toolResults >= 2) toolCall = null;
			else {
				const passage = prompt.match(/passages\\?":\[{\\?"id\\?":\\?"([^"\\]+)\\?",\\?"sectionId\\?":\\?"([^"\\]+)/);
				const ids = [passage?.[1] ?? "p_summary"];
				const section = passage?.[2] ?? "summary";
				toolCall = {
					name: "propose_edits",
					args: {
						title: "Tighten the first passage",
						changes: [
							{
								kind: "text",
								sectionId: section,
								passageId: ids[0] ?? "summary-1",
								text: "Game developer with 5+ years of professional experience creating engaging gameplay systems, specializing in Unity and C#.",
								why: "Leads with the outcome.",
							},
						],
					},
				};
			}
		}
		if (req.url.includes("chat/completions")) {
			if (parsed.stream) {
				res.writeHead(200, { "content-type": "text/event-stream" });
				const chunk = (delta, finish) =>
					`data: ${JSON.stringify({ id: "chatcmpl-stub", object: "chat.completion.chunk", created: 0, model: parsed.model ?? "stub", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
				if (toolCall) {
					res.write(
						chunk(
							{
								role: "assistant",
								tool_calls: [
									{
										index: 0,
										id: "call_stub",
										type: "function",
										function: { name: toolCall.name, arguments: JSON.stringify(toolCall.args) },
									},
								],
							},
							null,
						),
					);
					res.write(chunk({}, "tool_calls"));
				} else {
					res.write(chunk({ role: "assistant", content }, null));
					res.write(chunk({}, "stop"));
				}
				res.end("data: [DONE]\n\n");
			} else {
				res.writeHead(200, { "content-type": "application/json" });
				res.end(
					JSON.stringify({
						id: "chatcmpl-stub",
						object: "chat.completion",
						created: 0,
						model: parsed.model ?? "stub",
						choices: [
							{
								index: 0,
								message: toolCall
									? {
											role: "assistant",
											content: null,
											tool_calls: [
												{
													id: "call_stub",
													type: "function",
													function: { name: toolCall.name, arguments: JSON.stringify(toolCall.args) },
												},
											],
										}
									: { role: "assistant", content },
								finish_reason: toolCall ? "tool_calls" : "stop",
							},
						],
						usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
					}),
				);
			}
		} else if (req.url.includes("models")) {
			res.writeHead(200, { "content-type": "application/json" });
			res.end(JSON.stringify({ object: "list", data: [{ id: "stub", object: "model" }] }));
		} else {
			res.writeHead(404, { "content-type": "application/json" });
			res.end("{}");
		}
	});
});
await new Promise((r) => stub.listen(0, "127.0.0.1", r));
const stubURL = `http://127.0.0.1:${stub.address().port}/v1`;

const SCENES = {
	"browser-helper": ["docs/images/guides/career/browser-helper", 388, 478],
	"save-job-unread": ["docs/images/guides/adding-an-application/save-job-unread", 560, 612],
	"save-job-unread-phone": ["docs/images/guides/adding-an-application/save-job-unread-phone", 358, 718],
	"save-prepare-review": ["docs/images/guides/adding-an-application/save-prepare-review", 560, 722],
	"posting-ai-recovery": ["docs/images/guides/adding-an-application/posting-ai-recovery", 560, 766],
	"offer-currency-choice": ["docs/images/guides/career/offer-currency-choice", 560, 720],
	"chat-coach": ["docs/images/guides/career/chat-coach", 1040, 764],
	"first-message-research": ["docs/images/guides/career/first-message-research", 680, 214],
	"rx98-schedule-lookup-error": ["docs/images/guides/career/rx98-schedule-lookup-error", 480, 720],
	"forget-readback-retry": ["docs/images/guides/career/forget-readback-retry", 1280, 720],
	"today-dates-phone": ["docs/images/guides/career/today-dates-phone", 358, 272],
	"coming-up-offer-read-error": ["docs/images/guides/career/coming-up-offer-read-error", 380, 310],
	"today-prepare-now": ["docs/images/guides/career/today-prepare-now", 390, 1406],
	"standalone-story-practice": ["docs/images/guides/career/standalone-story-practice", 1440, 1000],
	"coach-question": ["docs/images/guides/career/coach-question", 1280, 1000],
	fit: ["docs/images/guides/career/fit", 1440, 1000],
	"rx98-fit-evidence": ["docs/images/guides/career/rx98-fit-evidence", 1280, 720],
	"fit-gap-resume": ["docs/images/guides/career/fit-gap-resume", 1040, 720],
	"story-approval": ["docs/images/guides/career/story-approval", 662, 561],
	"coach-practice-handoff": ["docs/images/guides/career/coach-practice-handoff", 1440, 1000],
	"chat-assistant": ["docs/images/guides/career/chat-assistant", 399, 664],
	"apply-answer-limit": ["docs/images/guides/career/apply-answer-limit", 1440, 1000],
	"prepare-application-review": ["docs/images/guides/career/prepare-application-review", 544, 1384],
};
const browser = await chromium.launch();
const work = mkdtempSync(resolve(tmpdir(), "agent4jobs-section-d-"));
const done = [];
const failed = [];

async function audit(page, name, clip) {
	const findings = await page.evaluate((clip) => {
		const visible = (e) => {
			const s = getComputedStyle(e);
			const r = e.getBoundingClientRect();
			const inClip =
				!clip ||
				(r.right > clip.x && r.left < clip.x + clip.width && r.bottom > clip.y && r.top < clip.y + clip.height);
			return inClip && s.display !== "none" && s.visibility !== "hidden" && r.width > 0 && r.height > 0;
		};
		const values = [document.title];
		for (const e of document.querySelectorAll("body *")) {
			if (!visible(e)) continue;
			const own = [...e.childNodes]
				.filter((n) => n.nodeType === 3)
				.map((n) => n.textContent.trim())
				.filter(Boolean)
				.join(" ");
			if (own) values.push(own);
			for (const a of ["aria-label", "title", "alt", "placeholder"]) {
				const v = e.getAttribute(a);
				if (v) values.push(v);
			}
		}
		const patterns = [/Reactive Resume/i, /reactive-resume/i, /rxresu/i, /\bRx\b/];
		return [...new Set(values.filter((v) => patterns.some((p) => p.test(v))))];
	}, clip);
	if (findings.length) throw new Error(`${name}: brand audit failed: ${findings.join(" | ")}`);
	console.log(`${name}: brand audit clean`);
}
async function settle(page) {
	await page.evaluate(async () => {
		await document.fonts.ready;
		await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
	});
	await page.waitForTimeout(700);
}
async function capture(name, page, clip) {
	const [path, width, height] = SCENES[name];
	await settle(page);
	await audit(page, name, clip);
	const png = resolve(work, `${name}.png`);
	await page.screenshot({ path: png, animations: "disabled", ...(clip ? { clip } : {}) });
	const output = resolve(root, `${path}.agent4jobs-candidate.png`);
	if (!clip || (clip.width === width && clip.height === height)) copyFileSync(png, output);
	else
		execFileSync(
			"ffmpeg",
			[
				"-y",
				"-loglevel",
				"error",
				"-i",
				png,
				"-vf",
				`scale=${width}:${height}:flags=lanczos`,
				"-frames:v",
				"1",
				output,
			],
			{ stdio: "inherit" },
		);
	console.log(`${name}: ${path}.agent4jobs-candidate.png (${width}x${height})`);
	done.push(name);
}
async function makePage(width = 1440, height = 1000) {
	const context = await browser.newContext({
		baseURL,
		viewport: { width, height },
		deviceScaleFactor: 1,
		locale: "en-GB",
		timezoneId: "Europe/London",
		reducedMotion: "reduce",
	});
	return { context, page: await context.newPage() };
}
async function api(page, method, path, data) {
	const response = await page.request.fetch(path, { method, data });
	if (!response.ok()) throw new Error(`${method} ${path} failed (${response.status()}): ${await response.text()}`);
	return response.json().catch(() => null);
}
// Fictional account with stub AI, one resume, applications, a fact and a story.
async function seed(page, label) {
	const username = `alex-${label}-${suffix}`.slice(0, 30);
	const response = await page.request.post("/api/auth/sign-up/email", {
		headers: { origin: baseURL, referer: `${baseURL}/auth/register` },
		data: {
			name: "Alex Morgan",
			email: `alex.${label}.${suffix}@example.test`,
			password: "DocsCapture123!",
			username,
			displayUsername: username,
			callbackURL: "/dashboard",
		},
	});
	if (!response.ok()) throw new Error(`Sign-up failed (${response.status()}): ${await response.text()}`);
	const provider = await api(page, "POST", "/api/openapi/ai-providers", {
		label: "Fictional local connection",
		provider: "openai-compatible",
		model: "stub",
		baseURL: stubURL,
		apiKey: "",
	});
	const tested = await api(page, "POST", `/api/openapi/ai-providers/${provider.id}/test`, {});
	if (tested.testStatus !== "success") throw new Error(`Stub provider test failed: ${tested.testError}`);
	await api(page, "PATCH", `/api/openapi/ai-providers/${provider.id}`, { id: provider.id, enabled: true });
	const resumeId = await api(page, "POST", "/api/openapi/resumes", {
		name: "Engineering base resume",
		tags: [],
		withSampleData: true,
	});
	const cedarId = await api(page, "POST", "/api/openapi/applications", {
		company: "Fictional Cedar",
		role: "Product engineer",
		status: "interview",
		location: "Berlin · Remote",
		description: "Build accessible tools. Enterprise onboarding experience helps.",
	});
	const factTexts = [
		"Cut checkout errors by 30% in 2025",
		"Led the design system used by six product teams",
		"Ran more than 40 customer interviews a year",
		"Lifted activation from 41% to 58%",
		"Seven years in product design",
		"Accessibility work in skills only",
		"Checkout and invoicing for 30 retail clients",
		"Seven years in business software",
		"Mentored two associate designers in 2025",
		"Shipped motion design for onboarding",
		"I wrote a setup checklist and reviewed it with support",
		"Restored fictional service by coordinating the response",
	];
	const factIds = [];
	for (const text of factTexts) {
		const fact = await api(page, "POST", "/api/openapi/career/facts", {
			applicationId: null,
			text,
			category: "accomplishment",
			source: { kind: "manual", id: "", quote: text },
		});
		factIds.push(fact.id ?? fact);
	}
	const story = await api(page, "POST", "/api/openapi/career/stories", {
		applicationId: null,
		title: "Fictional service recovery",
		situation: "A fictional service failed during a busy morning.",
		task: "Restore service and explain what changed.",
		action: "I coordinated the response and documented the handoff.",
		result: "Service recovered and the handoff was documented.",
		reflection: "Keep the evidence accurate.",
		factIds: factIds.slice(0, 1),
		tags: ["service-recovery"],
	});
	await api(page, "PUT", "/api/openapi/integrations/web-access", {
		provider: "firecrawl",
		apiKey: "fictional-docs-key",
	}).catch(() => null);
	return { provider, resumeId, cedarId, factIds, storyId: story.id ?? story };
}
async function dialogClip(page, name) {
	const [, width, height] = SCENES[name];
	const box = await page.locator("[role=dialog]:visible").last().boundingBox();
	if (!box) throw new Error(`${name}: dialog not visible`);
	return {
		x: Math.max(0, Math.round(box.x)),
		y: Math.max(0, Math.round(box.y)),
		width: Math.min(width, Math.round(box.width)),
		height: Math.min(height, Math.round(box.height)),
	};
}

async function allowConsent(page) {
	const allow = page.getByRole("button", { name: /Allow this operation|Allow and remember/ }).first();
	await allow.waitFor({ timeout: 20000 }).catch(() => {});
	if (await allow.count()) await allow.click().catch(() => {});
}
const scenes = {
	async "browser-helper"() {
		const { context, page } = await makePage(388, 478);
		await page.addInitScript(() => {
			const posting = {
				url: "https://jobs.lever.co/lumen-workshop/senior-product-designer",
				role: "Senior Product Designer",
				company: "Lumen Workshop",
				location: "Berlin, Germany",
				description:
					"We're looking for a product designer to shape our collaborative drawing tools. You'll work closely with engineering and research to bring new ideas from early sketches to shipping features.",
				truncated: false,
			};
			globalThis.chrome = {
				runtime: { getURL: () => "chrome-extension://fictional/" },
				storage: {
					local: {
						get: () => Promise.resolve({}),
						set: () => Promise.resolve(),
						remove: () => Promise.resolve(),
						setAccessLevel: () => Promise.resolve(),
					},
				},
				tabs: {
					query: () => Promise.resolve([{ id: 1, url: posting.url }]),
					create: () => Promise.resolve(),
				},
				scripting: { executeScript: () => Promise.resolve([{ result: posting }]) },
				permissions: { request: () => Promise.resolve(true), contains: () => Promise.resolve(true) },
			};
		});
		await page.goto("/capture-helper/popup.html");
		await page.getByText("Senior Product Designer").waitFor({ timeout: 30000 });
		await capture("browser-helper", page);
		await context.close();
	},
	async "save-job"() {
		const { context, page } = await makePage(1280, 900);
		await seed(page, "savejob");
		await page.goto("/dashboard/applications");
		await page.getByRole("button", { name: "Save a job", exact: true }).first().click();
		await page.getByText("Link or posting text").waitFor({ timeout: 30000 });
		const input = page.getByPlaceholder("https://…");
		await input.fill("https://jobs.example.com/software-engineer");
		await settle(page);
		await capture("save-job-unread", page, await dialogClip(page, "save-job-unread"));
		// Review state: paste the posting text, then fill the review fields.
		await page.getByText("paste the posting text").click();
		await page
			.locator("textarea:visible")
			.first()
			.fill("Engineer at Example. Build accessible web applications with TypeScript.");
		await page.waitForTimeout(1200);
		const fields = page.locator("[role=dialog]:visible input:visible");
		if ((await fields.count()) >= 2) {
			await fields.nth(0).fill("Example");
			await fields.nth(1).fill("Engineer");
		}
		await capture("save-prepare-review", page, await dialogClip(page, "save-prepare-review"));
		await context.close();
		// Phone width.
		const phone = await makePage(390, 844);
		await seed(phone.page, "savephone");
		await phone.page.goto("/dashboard/applications");
		await phone.page.getByRole("button", { name: "Save a job", exact: true }).first().click();
		await phone.page.getByText("Link or posting text").waitFor({ timeout: 30000 });
		await phone.page.getByPlaceholder("https://…").fill("https://jobs.example.com/software-engineer");
		await settle(phone.page);
		const clip = await dialogClip(phone.page, "save-job-unread-phone");
		await capture("save-job-unread-phone", phone.page, { ...clip, width: 358, height: 718 });
		await phone.context.close();
	},
	async "offer-currency-choice"() {
		const { context, page } = await makePage(1280, 900);
		await seed(page, "offer");
		await page.goto("/dashboard/career/offers");
		await page.getByRole("button", { name: "Add offer", exact: true }).first().click();
		await page.getByText(/You enter the terms yourself/).waitFor({ timeout: 30000 });
		const dialog = page.locator("[role=dialog]:visible").last();
		await dialog.locator("select:visible").first().selectOption({ index: 1 });
		await dialog.getByText("Select…").click();
		await page.locator("input:visible").last().fill("EUR");
		await page.waitForTimeout(800);
		await page.locator("[role=option]:visible").first().click();
		await dialog.locator("select:visible").nth(1).selectOption("month");
		await dialog.locator("input:visible").nth(2).fill("8000");
		await settle(page);
		await capture("offer-currency-choice", page, await dialogClip(page, "offer-currency-choice"));
		await context.close();
	},
	async "chat-coach"() {
		const { context, page } = await makePage(1040, 764);
		await seed(page, "coach");
		await page.goto("/dashboard/career/coach");
		await page.waitForTimeout(3000);
		await capture("chat-coach", page);
		await context.close();
	},
	async "first-message-research"() {
		const { context, page } = await makePage(1040, 900);
		await seed(page, "research");
		await page.goto("/dashboard/career/coach");
		await page.waitForTimeout(3500);
		const composer = page.locator("textarea:visible").first();
		await page.waitForFunction(
			() => {
				const t = document.querySelector("textarea");
				return t && !t.disabled;
			},
			null,
			{ timeout: 30000 },
		);
		await composer.fill("Research public design openings.");
		for (const label of [/Applications/, /Knowledge/]) {
			const chip = page.getByRole("button", { name: label }).last();
			if (await chip.count()) await chip.click().catch(() => {});
		}
		const chip = page.getByRole("button", { name: /Web research/ }).first();
		if (await chip.count()) await chip.click().catch(() => {});
		await page.waitForTimeout(800);
		await settle(page);
		const box = await composer.boundingBox();
		await capture("first-message-research", page, {
			x: Math.max(0, Math.round(box.x - 24)),
			y: Math.max(0, Math.round(box.y - 120)),
			width: 680,
			height: 214,
		});
		await context.close();
	},
	async "coach-question"() {
		const { context, page } = await makePage(1280, 1000);
		await seed(page, "question");
		await page.goto("/dashboard/career/coach");
		await page.waitForTimeout(3500);
		await page.locator("textarea:visible").first().fill("Ask me a question first");
		await page.keyboard.press("Enter");
		await page.waitForTimeout(2500);
		await allowConsent(page);
		await page.waitForTimeout(9000);
		await capture("coach-question", page);
		await context.close();
	},
	async "story-approval"() {
		const { context, page } = await makePage(1280, 1000);
		await seed(page, "story");
		await page.goto("/dashboard/career/coach");
		await page.waitForTimeout(3500);
		await page
			.locator("textarea:visible")
			.first()
			.fill(
				"Turn my onboarding story into a story for Knowledge. I wrote a setup checklist and reviewed it with support.",
			);
		await page.keyboard.press("Enter");
		await page.waitForTimeout(2000);
		await allowConsent(page);
		await page.getByText("Save this story to Knowledge?").waitFor({ timeout: 30000 });
		await settle(page);
		const card = page.getByText("Save this story to Knowledge?");
		const box = await card.boundingBox();
		await capture("story-approval", page, {
			x: Math.max(0, Math.round(box.x - 24)),
			y: Math.max(0, Math.round(box.y - 24)),
			width: 662,
			height: 561,
		});
		await context.close();
	},
	async "standalone-story-practice"() {
		const { context, page } = await makePage(1440, 1000);
		const { storyId } = await seed(page, "practice");
		await page.goto(`/dashboard/career/knowledge/stories/${storyId}?practice=true`);
		await page.waitForTimeout(5000);
		const practise = page.getByRole("button", { name: /Practise this story|Practice this story/ }).first();
		if (await practise.count()) await practise.click();
		await page.waitForTimeout(3000);
		const answer = page.locator("textarea:visible").first();
		if (await answer.count())
			await answer.fill("I restored fictional service by coordinating the response and documenting the handoff.");
		const feedback = page.getByRole("button", { name: "Get feedback", exact: true }).first();
		if (await feedback.count()) await feedback.click();
		await page.waitForTimeout(2000);
		await allowConsent(page);
		await page.waitForTimeout(9000);
		await settle(page);
		await capture("standalone-story-practice", page);
		await context.close();
	},
	async "posting-ai-recovery"() {
		const { context, page } = await makePage(1280, 1000);
		await seed(page, "posting");
		await page.goto("/dashboard/applications");
		await page.waitForTimeout(3500);
		await page.getByRole("button", { name: "Save a job", exact: true }).first().click();
		await page.getByText("Link or posting text").waitFor({ timeout: 30000 });
		await page.getByText("paste the posting text").click();
		const text =
			"Fictional responsibilities without structured employer details. " +
			"Build accessible tools and keep customer information private. ".repeat(12);
		await page.locator("textarea:visible").first().fill(text);
		const read = page.getByRole("button", { name: /Read it|Read with AI/ }).first();
		if (await read.count()) await read.click();
		await page.waitForTimeout(2000);
		await allowConsent(page);
		await page.waitForTimeout(9000);
		const fields = page.locator("[role=dialog]:visible input:visible");
		if ((await fields.count()) >= 2) {
			await fields.nth(0).fill("Fictional Studio");
			await fields.nth(1).fill("Tools Engineer");
		}
		await capture("posting-ai-recovery", page, await dialogClip(page, "posting-ai-recovery"));
		await context.close();
	},
	async "rx98-schedule-lookup-error"() {
		const { context, page } = await makePage(1280, 1000);
		await seed(page, "schedule");
		await page.route(/\/api\/rpc\//, async (route) => {
			const body = route.request().postData() ?? "";
			if (/aiProviders/.test(route.request().url()) || body.includes("aiProviders"))
				await route.fulfill({
					status: 500,
					contentType: "application/json",
					body: JSON.stringify({ message: "Fictional lookup failure" }),
				});
			else await route.continue();
		});
		await page.goto("/dashboard/career/schedules");
		await page.waitForTimeout(4000);
		await page
			.getByRole("button", { name: /New schedule/ })
			.first()
			.click();
		await page.waitForTimeout(2000);
		await page.getByText("Interview prep", { exact: true }).last().click();
		await page.waitForTimeout(3500);
		await capture("rx98-schedule-lookup-error", page, await dialogClip(page, "rx98-schedule-lookup-error"));
		await context.close();
	},
	async today() {
		const { context, page } = await makePage(390, 1406);
		const { cedarId } = await seed(page, "today");
		const inDays = (d, h = 9) => {
			const date = new Date();
			date.setUTCDate(date.getUTCDate() + d);
			date.setUTCHours(h, 0, 0, 0);
			return date.toISOString();
		};
		await api(page, "POST", "/api/openapi/career/schedules", {
			applicationId: cedarId,
			kind: "follow-up",
			query: "Email Maya",
			interviewId: null,
			lead: null,
			enabled: true,
			email: false,
			nextRunAt: inDays(2),
			timezone: "Europe/London",
			intervalDays: null,
			aiProviderId: null,
		}).catch(() => null);
		await api(page, "POST", `/api/openapi/applications/${cedarId}/interviews`, {
			id: cedarId,
			at: inDays(1, 10),
			kind: "technical",
			durationMinutes: 60,
			location: "Fictional video call",
			notes: "",
			participants: [],
			timezone: "Europe/London",
		}).catch(() => null);
		await api(page, "POST", "/api/openapi/career/offers", {
			applicationId: cedarId,
			version: "written",
			currency: "EUR",
			period: "year",
			base: 95000,
			variable: null,
			respondBy: inDays(3, 17),
		}).catch(() => null);
		const deadlineId = await api(page, "POST", "/api/openapi/applications", {
			company: "Fictional Deadline Labs",
			role: "Product engineer",
			status: "offer",
		});
		await api(page, "POST", "/api/openapi/career/offers", {
			applicationId: deadlineId,
			version: "written",
			currency: "EUR",
			period: "year",
			base: 95000,
			variable: null,
			respondBy: inDays(3, 17),
		}).catch(() => null);
		await api(page, "POST", "/api/openapi/career/schedules", {
			applicationId: deadlineId,
			kind: "follow-up",
			query: "Email Maya",
			interviewId: null,
			lead: null,
			enabled: true,
			email: false,
			nextRunAt: inDays(2),
			timezone: "Europe/London",
			intervalDays: null,
			aiProviderId: null,
		}).catch(() => null);
		await page.goto("/dashboard");
		await page.waitForTimeout(6000);
		await capture("today-prepare-now", page);
		const coming = page.getByText("Coming up", { exact: false }).first();
		if (await coming.count()) {
			const box = await coming.boundingBox();
			await capture("today-dates-phone", page, {
				x: Math.max(0, Math.round(box.x - 16)),
				y: Math.max(0, Math.round(box.y - 16)),
				width: 358,
				height: 272,
			});
		}
		await context.close();
	},
	async "forget-readback-retry"() {
		const { context, page } = await makePage(1280, 720);
		await seed(page, "forget");
		let failReads = false;
		await page.route(/\/api\/rpc\//, async (route) => {
			if (failReads && /career|knowledge|facts/i.test(route.request().url()))
				await route.fulfill({
					status: 500,
					contentType: "application/json",
					body: JSON.stringify({ message: "Fictional read failure" }),
				});
			else await route.continue();
		});
		await page.goto("/dashboard/career/knowledge/facts");
		await page.waitForTimeout(5000);
		await page.getByText("Restored fictional service by coordinating the response").first().click();
		await page.waitForTimeout(2000);
		failReads = true;
		await page.getByRole("button", { name: "Forget", exact: true }).first().click();
		await page.waitForTimeout(2500);
		const confirm = page.getByRole("button", { name: /Forget|Confirm|Yes/ }).last();
		if (await confirm.count()) await confirm.click().catch(() => {});
		await page.waitForTimeout(4000);
		await capture("forget-readback-retry", page);
		await context.close();
	},
	async "fit-variants"() {
		for (const [name, width, height, company, role] of [
			["fit", 1440, 1000, "Lumen", "Product designer"],
			["rx98-fit-evidence", 1280, 720, "Lumen", "Product designer"],
			["fit-gap-resume", 1040, 720, "Fictional Cedar", "Operations lead"],
		]) {
			const { context, page } = await makePage(width, height);
			await seed(page, `fit${name}`);
			const appId = await api(page, "POST", "/api/openapi/applications", {
				company,
				role,
				status: "saved",
				location: "Berlin · Remote",
				description:
					company === "Lumen"
						? "Design systems at scale, research with customers, accessibility, payments and motion design."
						: "Enterprise onboarding experience helps. Build accessible tools.",
			});
			await page.goto(`/dashboard/applications/${appId}/fit`);
			await page.waitForTimeout(6000);
			const check = page.getByRole("button", { name: /Check fit|Check again/ }).first();
			if (await check.count()) await check.click();
			await page.waitForTimeout(2000);
			await allowConsent(page);
			await page.waitForTimeout(10000);
			await capture(name, page);
			await context.close();
		}
	},
	async "coach-practice-handoff"() {
		const { context, page } = await makePage(1440, 1000);
		await seed(page, "handoff");
		await page.goto("/dashboard/career/coach");
		await page.waitForTimeout(4000);
		await page.locator("textarea:visible").first().fill("Ask me a question first");
		await page.keyboard.press("Enter");
		await page.waitForTimeout(2000);
		await allowConsent(page);
		await page.getByText(/Have you done accessibility work/).waitFor({ timeout: 30000 });
		await page.getByText("Yes, I have", { exact: true }).click();
		await page.waitForTimeout(2500);
		await allowConsent(page);
		await page
			.getByText(/Practice in Fictional Cedar/)
			.waitFor({ timeout: 30000 })
			.catch(() => {});
		await page.waitForTimeout(2000);
		await page.locator("textarea:visible").first().fill("Fictional unsent continuation");
		await settle(page);
		await capture("coach-practice-handoff", page);
		await context.close();
	},
	async "chat-assistant"() {
		const { context, page } = await makePage(1440, 764);
		const { resumeId } = await seed(page, "assistant");
		await page.goto(`/builder/${resumeId}`);
		await page.waitForTimeout(15000);
		const assistant = page.getByRole("button", { name: /Assistant/ }).first();
		if (await assistant.count()) await assistant.click();
		await page.waitForTimeout(10000);
		const input = page.locator("textarea:visible").last();
		if (await input.count()) {
			await input.fill("Tighten the first summary paragraph. Leave the proposed edit for my review.");
			await page.waitForTimeout(800);
			const box2 = await input.boundingBox();
			// Send button sits at the composer's bottom-right.
			await page.mouse.click(box2.x + box2.width + 40, box2.y + box2.height - 14);
			await page.waitForTimeout(2000);
			await allowConsent(page);
			await page.waitForTimeout(10000);
		}
		const box = await page.locator("textarea:visible").last().boundingBox();
		await capture(
			"chat-assistant",
			page,
			box
				? {
						x: Math.max(0, Math.round(box.x - 16)),
						y: Math.max(0, Math.round(box.y + box.height - 648)),
						width: 399,
						height: 664,
					}
				: undefined,
		);
		await context.close();
	},
	async apply() {
		const { context, page } = await makePage(1440, 1000);
		const { cedarId } = await seed(page, "apply");
		await page.goto(`/dashboard/applications/${cedarId}/apply`);
		await page.waitForTimeout(7000);
		await page.getByRole("button", { name: "Add a question", exact: true }).click();
		await page.waitForTimeout(2000);
		await page
			.getByPlaceholder("Paste the question from the form")
			.fill("Describe a reliability improvement (150 words max).");
		await page.waitForTimeout(1500);
		const draft = page.getByRole("button", { name: /Draft/ }).first();
		if (await draft.count()) await draft.click();
		await page.waitForTimeout(2000);
		await allowConsent(page);
		await page.waitForTimeout(9000);
		await capture("apply-answer-limit", page);
		await context.close();
	},
	async "prepare-application-review"() {
		const { context, page } = await makePage(1280, 1600);
		await seed(page, "prepare");
		const cedarId = await api(page, "POST", "/api/openapi/applications", {
			company: "Fictional Cedar",
			role: "Product engineer",
			status: "saved",
			location: "Berlin · Remote",
			description: "Build accessible tools. Enterprise onboarding experience helps.",
		});
		await page.goto(`/dashboard/applications/${cedarId}/apply`);
		await page.waitForTimeout(7000);
		const prepResume = page.getByRole("button", { name: /Prepare a resume|Copy a resume|Choose a resume/ }).first();
		if (await prepResume.count()) await prepResume.click();
		await page.waitForTimeout(3000);
		const createOpen = page.getByRole("button", { name: "Create and open", exact: true }).first();
		if (await createOpen.count()) await createOpen.click();
		await page.waitForTimeout(8000);
		await page.goto(`/dashboard/applications/${cedarId}/apply`);
		await page.waitForTimeout(7000);
		const postingBox = page.locator("textarea:visible").first();
		if (await postingBox.count()) {
			await postingBox.fill("Build accessible tools. Enterprise onboarding experience helps.");
			await page.getByRole("button", { name: "Save posting", exact: true }).click();
			await page.waitForTimeout(3000);
		}
		const resumeRow = page.getByText("None selected", { exact: true }).first();
		if (await resumeRow.count()) await resumeRow.click();
		await page.waitForTimeout(2500);
		const baseResume = page.getByText("Engineering base resume", { exact: false }).last();
		if (await baseResume.count()) await baseResume.click().catch(() => {});
		await page.waitForTimeout(3500);
		const prepare = page.getByRole("button", { name: "Prepare drafts", exact: true }).first();
		if (await prepare.count()) await prepare.click();
		await page.waitForTimeout(3000);
		const questions = page.locator("[role=dialog]:visible textarea:visible").first();
		if (await questions.count())
			await questions.fill("Why do you want this role?\n\nDescribe a reliability improvement (150 words max).");
		await page.locator("[role=dialog]:visible").getByRole("button", { name: "Prepare drafts", exact: true }).click();
		await page.waitForTimeout(2500);
		await allowConsent(page);
		await page.waitForTimeout(20000);
		await capture("prepare-application-review", page, await dialogClip(page, "prepare-application-review"));
		await context.close();
	},
};

try {
	const names = wanted.length ? wanted : Object.keys(scenes);
	for (const name of names) {
		if (!scenes[name]) {
			failed.push(`${name}: no scene implemented`);
			continue;
		}
		try {
			await scenes[name]();
		} catch (error) {
			failed.push(`${name}: ${error.message.split("\n")[0]}`);
			console.error(`FAILED ${name}: ${error.message}`);
		}
	}
} finally {
	await browser.close();
	stub.close();
}
console.log(`Captured: ${done.join(", ") || "none"}`);
if (failed.length) console.log(`Failed: ${failed.join(" | ")}`);
