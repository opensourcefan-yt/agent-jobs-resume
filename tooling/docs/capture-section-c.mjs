#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

// Section C (AI / assistant) guide screenshots, recreated from a local Agent4Jobs instance.
//   node tooling/docs/capture-section-c.mjs --base-url http://localhost:3000 [--only name,name]
// A fictional OpenAI-compatible stub runs inside this script; the app talks to it as a saved
// provider, so no real key or external service is involved. Writes *.agent4jobs-candidate.*
// beside the originals and never overwrites an original. Review, then promote deliberately.
const root = resolve(import.meta.dirname, "../..");
const baseArg = process.argv.indexOf("--base-url");
const baseURL = (baseArg >= 0 ? process.argv[baseArg + 1] : process.env.DOCS_CAPTURE_BASE_URL)?.replace(/\/$/, "");
if (!baseURL) throw new Error("Pass --base-url http://localhost:3000");
const onlyArg = process.argv.indexOf("--only");
const only = onlyArg >= 0 ? new Set(process.argv[onlyArg + 1].split(",")) : null;
const suffix = Date.now().toString(36);

const SCENES = [
	["assistant-beside-the-page", "using-the-assistant/assistant-beside-the-page", 1440, 1000, "webp"],
	["model-menu", "using-the-assistant/model-menu", 1440, 1000, "webp"],
	["clarifying-question-card", "using-the-assistant/clarifying-question-card", 1440, 1000, "webp"],
	["answer-knowledge-review", "using-the-assistant/answer-knowledge-review", 399, 1344, "png"],
	["attachment-removal", "using-the-assistant/attachment-removal", 1440, 1000, "png"],
	["past-conversations", "using-the-assistant/past-conversations", 399, 664, "png"],
	["proposal-page-fit", "using-the-assistant/proposal-page-fit", 365, 77, "png"],
	["restored-reviewed-wording", "using-the-assistant/restored-reviewed-wording", 365, 497, "png"],
	["rx98-explicit-destination", "using-the-assistant/rx98-explicit-destination", 399, 664, "png"],
	["rx98-off-local-accept", "using-the-assistant/rx98-off-local-accept", 399, 664, "png"],
	["save-read-posting", "using-the-assistant/save-read-posting", 367, 241, "png"],
	["structural-change-set", "using-the-assistant/structural-change-set", 734, 919, "webp"],
	["accepted-writing-sources", "using-ai/accepted-writing-sources", 440, 1000, "png"],
	["ai-agent-tools-screenshot-1", "ai-agent-tools/screenshot-1", 1600, 900, "webp"],
	["tool-status-in-conversation", "ai-agent-tools/tool-status-in-conversation", 399, 944, "webp"],
	["using-ai-agent-screenshot-2", "using-ai-agent/screenshot-2", 1600, 900, "webp"],
	["custom-styles-screenshot-1", "using-custom-styles/screenshot-1", 908, 1814, "webp"],
	["improve-approval", "using-private-notes/improve-approval", 440, 222, "webp"],
	["report-and-fix", "using-the-ats-checker/report-and-fix", 1440, 1000, "webp"],
	["rx98-unsent-draft", "using-the-command-bar/rx98-unsent-draft", 399, 664, "png"],
	["letter-ai-provenance", "writing-a-cover-letter/letter-ai-provenance", 399, 675, "png"],
	["letter-design-language", "writing-a-cover-letter/letter-design-language", 1280, 1500, "png"],
	["letter-improve-review", "writing-a-cover-letter/letter-improve-review", 365, 287, "png"],
	["letter-length-and-design", "writing-a-cover-letter/letter-length-and-design", 399, 103, "webp"],
];
const scenes = Object.fromEntries(
	SCENES.map(([name, path, width, height, format]) => [
		name,
		{ name, output: `docs/images/guides/${path}.agent4jobs-candidate.${format}`, width, height, format },
	]),
);
const wanted = (name) => !only || only.has(name);

// ---- Fictional OpenAI-compatible stub -------------------------------------------------
// `stubMode` selects the scripted reply sequence for the next assistant run; `stubStep`
// counts model calls within that run (tool call, then the follow-up after the tool result).
let stubMode = "text";
let stubStep = 0;
const stubLog = [];
function setStub(mode) {
	stubMode = mode;
	stubStep = 0;
}
function toolText(messages, _name) {
	for (const m of [...messages].reverse()) {
		const text = typeof m.content === "string" ? m.content : JSON.stringify(m.content ?? "");
		if (m.role === "tool" && text.length > 40) return text;
	}
	return "";
}
function summaryPassage(messages) {
	const text = toolText(messages);
	const seg = text.slice(text.indexOf('"passages"'));
	const m = seg.match(/\{"id":"([^"]+)","sectionId":"summary","location":"[^"]*","text":"((?:[^"\\]|\\.)*)"/);
	return { id: m?.[1], text: m ? JSON.parse(`"${m[2]}"`) : "", near: seg.slice(0, 300) };
}
function scriptedReply(messages) {
	const step = stubStep++;
	const lastUser = [...messages].reverse().find((m) => m.role === "user");
	const userText = typeof lastUser?.content === "string" ? lastUser.content : JSON.stringify(lastUser?.content ?? "");
	if (userText.includes("single character")) return { text: "1" };
	switch (stubMode) {
		case "question":
			if (step === 0)
				return {
					tool: "ask_user_question",
					args: {
						question: "Do you have accessibility experience I can mention for this role?",
						choices: ["Yes, I have", "No, skip it"],
					},
				};
			return { text: "Thank you. I will keep that in mind for the next draft." };
		case "propose-summary": {
			if (step === 0) return { tool: "read_resume", args: {} };
			if (step === 1) {
				const { id, text: original, near } = summaryPassage(messages);
				stubLog.push(`summary passage id=${id} near=${near.slice(0, 300)}`);
				return {
					tool: "propose_edits",
					args: {
						title: "Tighten the first passage",
						changes: [
							{
								kind: "text",
								sectionId: "summary",
								passageId: id,
								text: `${original} Audited the fictional checkout flow with keyboard users.`,
								why: "Adds the accessibility audit you described, in your own terms.",
							},
						],
					},
				};
			}
			return { text: "I proposed one edit to the summary for your review." };
		}
		case "structural": {
			if (step === 0) return { tool: "read_resume", args: {} };
			if (step === 1) {
				stubLog.push(`structural read=${toolText(messages).slice(0, 1200)}`);
				return {
					tool: "propose_edits",
					args: {
						title: "Headline and certification",
						changes: [
							{
								kind: "field",
								target: { sectionId: "basics", field: "headline" },
								before: "Game Developer | Unity & Unreal Engine Specialist",
								value: "Senior Designer",
								why: "Use the headline you supplied.",
							},
							{
								kind: "entry",
								sectionId: "certifications",
								type: "certifications",
								entryJson: JSON.stringify({
									title: "First Aid",
									issuer: "Red Cross",
									date: "2024-04",
									website: { url: "", label: "", inlineLink: false },
									description: "",
								}),
								why: "Keep the certification and date in their own entry.",
							},
						],
					},
				};
			}
			return { text: "I proposed the headline and certification as one set for your review." };
		}
		case "read-posting": {
			if (step === 0) return { tool: "read_page", args: { url: "https://jobs.example/fixture-role" } };
			return {
				text: "I read the fictional posting. Confirm the company and role below before saving it.",
			};
		}
		default:
			return { text: "Hello from the fictional local connection." };
	}
}
function structuredReply(body) {
	// Non-streaming JSON-schema calls (Improve and friends): synthesise from the schema.
	const schema = body.response_format?.json_schema?.schema ?? body.response_format?.schema;
	const fill = (s, key = "") => {
		if (!s || typeof s !== "object") return "Fictional text.";
		if (s.enum) return s.enum[0];
		if (s.type === "object" || s.properties) {
			const out = {};
			for (const [k, v] of Object.entries(s.properties ?? {})) out[k] = fill(v, k);
			return out;
		}
		if (s.type === "array") return s.minItems ? [fill(s.items)] : [];
		if (s.type === "number" || s.type === "integer") return 1;
		if (s.type === "boolean") return true;
		if (/why|reason|note/i.test(key)) return "Uses a direct verb.";
		if (/text|rewrite|improved|suggestion|body|content/i.test(key)) return "Led fictional delivery work.";
		return "Fictional text.";
	};
	return JSON.stringify(fill(schema));
}
const stub = createServer((req, res) => {
	let raw = "";
	req.on("data", (c) => (raw += c));
	req.on("end", () => {
		let body = {};
		try {
			body = JSON.parse(raw);
		} catch {}
		stubLog.push(
			`${req.method} ${req.url} model=${body.model} stream=${body.stream} mode=${stubMode} step=${stubStep}`,
		);
		if (req.url.includes("/models")) {
			res.writeHead(200, { "content-type": "application/json" });
			res.end(JSON.stringify({ object: "list", data: [{ id: "stub-main", object: "model" }] }));
			return;
		}
		const reply = body.response_format ? { text: structuredReply(body) } : scriptedReply(body.messages ?? []);
		if (body.stream) {
			res.writeHead(200, { "content-type": "text/event-stream" });
			const chunk = (delta, finish = null) =>
				`data: ${JSON.stringify({ id: "chatcmpl-stub", object: "chat.completion.chunk", created: 1, model: body.model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
			res.write(chunk({ role: "assistant", content: "" }));
			if (reply.tool) {
				const args = JSON.stringify(reply.args);
				res.write(
					chunk({
						tool_calls: [
							{ index: 0, id: `call_${stubStep}`, type: "function", function: { name: reply.tool, arguments: "" } },
						],
					}),
				);
				res.write(chunk({ tool_calls: [{ index: 0, function: { arguments: args } }] }));
				res.write(chunk({}, "tool_calls"));
			} else {
				res.write(chunk({ content: reply.text }));
				res.write(chunk({}, "stop"));
			}
			res.write("data: [DONE]\n\n");
			res.end();
			return;
		}
		res.writeHead(200, { "content-type": "application/json" });
		res.end(
			JSON.stringify({
				id: "chatcmpl-stub",
				object: "chat.completion",
				created: 1,
				model: body.model,
				choices: [
					{
						index: 0,
						message: reply.tool
							? {
									role: "assistant",
									content: null,
									tool_calls: [
										{
											id: `call_${stubStep}`,
											type: "function",
											function: { name: reply.tool, arguments: JSON.stringify(reply.args) },
										},
									],
								}
							: { role: "assistant", content: reply.text },
						finish_reason: reply.tool ? "tool_calls" : "stop",
					},
				],
				usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
			}),
		);
	});
});
await new Promise((r) => stub.listen(0, "127.0.0.1", r));
const stubURL = `http://127.0.0.1:${stub.address().port}/v1`;
console.log(`stub provider at ${stubURL}`);

// ---- Capture helpers (same conventions as capture-remaining-guides.mjs) ---------------
const browser = await chromium.launch();
const work = mkdtempSync(resolve(tmpdir(), "agent4jobs-section-c-"));
async function audit(page, scene, clip) {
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
	if (findings.length) throw new Error(`${scene}: brand audit failed: ${findings.join(" | ")}`);
	console.log(`${scene}: brand audit clean`);
}
async function settle(page) {
	await page.evaluate(async () => {
		await document.fonts.ready;
		await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
	});
	await page.waitForTimeout(700);
}
function convert(png, scene, scale) {
	const output = resolve(root, scene.output);
	if (scene.format === "png" && !scale) copyFileSync(png, output);
	else
		execFileSync(
			"ffmpeg",
			[
				"-y",
				"-loglevel",
				"error",
				"-i",
				png,
				...(scale ? ["-vf", `scale=${scene.width}:${scene.height}:flags=lanczos`] : []),
				...(scene.format === "png" ? ["-c:v", "png"] : ["-c:v", "libwebp", "-quality", "82"]),
				"-frames:v",
				"1",
				output,
			],
			{ stdio: "inherit" },
		);
	console.log(`${scene.name}: ${scene.output} (${scene.width}x${scene.height})`);
}
async function capture(name, page, clip, scale = false) {
	const scene = scenes[name];
	await audit(page, name, clip);
	const png = resolve(work, `${name}.png`);
	await page.screenshot({ path: png, animations: "disabled", ...(clip ? { clip } : {}) });
	convert(png, scene, scale);
}
async function makePage(width = 1440, height = 1000, colorScheme = "light") {
	const context = await browser.newContext({
		baseURL,
		viewport: { width, height },
		deviceScaleFactor: 1,
		locale: "en-GB",
		timezoneId: "Europe/London",
		colorScheme,
		reducedMotion: "reduce",
	});
	const page = await context.newPage();
	// The capture VM cannot reach Google Fonts; serve local Noto files for the same
	// requests so the page renders instead of showing the font error.
	await page.route(/fonts\.gstatic\.(com|cn)/, async (route) => {
		const url = route.request().url();
		const serif = /serif/i.test(url);
		const file = `/usr/share/fonts/truetype/noto/Noto${serif ? "Serif" : "Sans"}-Regular.ttf`;
		await route.fulfill({ status: 200, contentType: "font/ttf", body: readFileSync(file) });
	});
	return { context, page };
}
async function signup(page, label) {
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
	return username;
}
async function rpc(page, path, data) {
	const response = await page.request.post(`/api/rpc/${path}`, { data: { json: data } });
	const text = await response.text();
	if (!response.ok()) throw new Error(`${path} failed (${response.status()}): ${text.slice(0, 400)}`);
	return JSON.parse(text).json;
}
async function api(page, method, path, data) {
	const response = await page.request.fetch(path, { method, data });
	if (!response.ok()) throw new Error(`${method} ${path} failed (${response.status()}): ${await response.text()}`);
	return response.json().catch(() => null);
}
async function addProvider(page, label, model = "stub") {
	const created = await rpc(page, "aiProviders/create", {
		label,
		provider: "openai-compatible",
		model,
		fastModel: "stub-fast",
		baseURL: stubURL,
		apiKey: "stub-key",
	});
	const tested = await rpc(page, "aiProviders/test", { id: created.id });
	if (tested.testStatus !== "success") throw new Error(`provider test failed: ${tested.testError}`);
	return created.id;
}
async function waitPageRendered(page) {
	for (let attempt = 0; attempt < 3; attempt++) {
		await page
			.waitForFunction(
				() =>
					!document.body.innerText.includes("Loading page") ||
					document.body.innerText.includes("Fonts could not be loaded"),
				null,
				{ timeout: 90000 },
			)
			.catch(() => console.log("page still loading after 90s"));
		const retry = page.getByRole("button", { name: "Try again", exact: true });
		if (!(await retry.count())) break;
		console.log("font load failed; retrying render");
		await retry.first().click();
		await page.waitForTimeout(3000);
	}
	await settle(page);
}
async function openBuilder(page, resumeId) {
	await page.goto(`/builder/${resumeId}`);
	await page
		.getByRole("button", { name: "Assistant", exact: true })
		.first()
		.waitFor({ timeout: 45000 })
		.catch(async () => {
			console.log(
				"builder not ready:",
				page.url(),
				(
					await page
						.locator("body")
						.innerText()
						.catch(() => "")
				).slice(0, 600),
			);
			await page.reload();
			await page.getByRole("button", { name: "Assistant", exact: true }).first().waitFor({ timeout: 60000 });
		});
	await waitPageRendered(page);
}
async function openAssistant(page) {
	await page.getByRole("button", { name: "Assistant", exact: true }).first().click();
	await page.getByPlaceholder(/Ask, or describe/).waitFor({ timeout: 30000 });
	await settle(page);
}
async function allowSharing(page) {
	const allow = page.getByRole("button", { name: "Allow this operation", exact: true });
	await allow.waitFor({ timeout: 20000 }).catch(() => {});
	if (await allow.count()) {
		await allow.click();
		await page.waitForTimeout(500);
	}
}
async function send(page, text) {
	const box = page.getByPlaceholder(/Ask, or describe/).first();
	await box.fill(text);
	await box.press("Enter");
	await allowSharing(page);
}
const panelClip = (height) => ({ x: 0, y: 56, width: 399, height });
async function scrollPanelTo(page, text) {
	await page.evaluate((t) => {
		const el = [...document.querySelectorAll("*")].find(
			(e) => e.childNodes.length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.includes(t)),
		);
		el?.scrollIntoView({ block: "start" });
	}, text);
	await page.waitForTimeout(800);
}

try {
	// Shared fictional account: sample resume + two stub providers.
	const main = await makePage();
	await signup(main.page, "sectionc");
	const providerId = await addProvider(main.page, "Fictional AI");
	const resumeId = await api(main.page, "POST", "/api/openapi/resumes", {
		name: "Game Developer Resume",
		tags: [],
		withSampleData: true,
	});
	console.log(`resume ${resumeId} provider ${providerId}`);

	if (wanted("assistant-beside-the-page") || wanted("model-menu")) {
		await openBuilder(main.page, resumeId);
		await openAssistant(main.page);
		if (wanted("assistant-beside-the-page")) await capture("assistant-beside-the-page", main.page);
		if (wanted("model-menu")) {
			await main.page
				.getByText(/Fictional AI/)
				.first()
				.click();
			await main.page.waitForTimeout(1200);
			await capture("model-menu", main.page);
			await main.page.keyboard.press("Escape");
		}
	}

	if (wanted("clarifying-question-card") || wanted("answer-knowledge-review")) {
		setStub("question");
		await openBuilder(main.page, resumeId);
		await openAssistant(main.page);
		await send(main.page, "Tailor this resume to a role that asks for accessibility experience");
		await main.page.getByText("Yes, I have", { exact: true }).waitFor({ timeout: 60000 });
		await settle(main.page);
		if (wanted("clarifying-question-card")) await capture("clarifying-question-card", main.page);
		if (wanted("answer-knowledge-review")) {
			await main.page.setViewportSize({ width: 1440, height: 1400 });
			await main.page.getByText("Yes, I have", { exact: true }).click();
			await allowSharing(main.page);
			const remember = main.page.getByRole("button", { name: "Remember", exact: true });
			await remember.waitFor({ timeout: 60000 });
			await remember.click();
			await main.page.getByLabel("Remember as a fact in Knowledge").waitFor({ timeout: 30000 });
			await settle(main.page);
			await capture("answer-knowledge-review", main.page, panelClip(1344));
		}
	}
	if (
		wanted("tool-status-in-conversation") ||
		wanted("proposal-page-fit") ||
		wanted("past-conversations") ||
		wanted("rx98-explicit-destination") ||
		wanted("rx98-off-local-accept") ||
		wanted("restored-reviewed-wording")
	) {
		setStub("propose-summary");
		await main.page.setViewportSize({ width: 1440, height: 1000 });
		await openBuilder(main.page, resumeId);
		await openAssistant(main.page);
		await send(main.page, "Tighten the first passage. I am applying for accessibility roles. Please tighten it.");
		await main.page
			.getByText(/proposed edit/)
			.first()
			.waitFor({ timeout: 90000 });
		await main.page
			.getByText(/Page fit:/)
			.waitFor({ timeout: 60000 })
			.catch(() => console.log("no page fit line"));
		await settle(main.page);
		console.log("proposal panel:", (await main.page.locator("body").innerText()).slice(0, 2000));
		if (wanted("tool-status-in-conversation")) await capture("tool-status-in-conversation", main.page, panelClip(944));
		if (wanted("proposal-page-fit")) {
			const head = main.page.getByText(/Tighten the first passage · 1 proposed edit/).first();
			const box = await head.boundingBox();
			console.log("page-fit head box", box);
			await capture("proposal-page-fit", main.page, {
				x: Math.max(0, Math.round(box.x - 8)),
				y: Math.max(0, Math.round(box.y - 8)),
				width: 365,
				height: 77,
			});
		}
		if (wanted("past-conversations")) {
			await main.page.getByRole("button", { name: "Conversations", exact: true }).click();
			await main.page.waitForTimeout(2000);
			console.log("history:", (await main.page.locator("body").innerText()).slice(0, 1200));
			await capture("past-conversations", main.page, panelClip(664));
		}
		if (wanted("rx98-explicit-destination") || wanted("rx98-off-local-accept") || wanted("restored-reviewed-wording")) {
			const back = main.page.getByText("Tighten the first passage", { exact: true }).first();
			if (await back.count()) await back.click().catch(() => {});
			await main.page.waitForTimeout(2000);
		}
		if (wanted("rx98-explicit-destination")) {
			await addProvider(main.page, "Fictional alternate AI", "stub-alt");
			await main.page.reload();
			await waitPageRendered(main.page);
			await main.page
				.getByPlaceholder(/Ask, or describe/)
				.waitFor({ timeout: 30000 })
				.catch(async () => {
					await openAssistant(main.page);
				});
			await main.page
				.getByText(/Fictional AI/)
				.first()
				.click();
			await main.page.waitForTimeout(1000);
			console.log("provider menu:", (await main.page.locator("body").innerText()).slice(0, 1200));
			await main.page.getByText("Fictional alternate AI", { exact: true }).first().click();
			await main.page.waitForTimeout(2500);
			console.log("after switch:", (await main.page.locator("body").innerText()).slice(0, 1600));
			const confirm = main.page.getByRole("button", { name: /Use|Switch|Confirm|Allow/ }).last();
			if (await confirm.count()) {
				console.log("confirm button:", await confirm.innerText().catch(() => "?"));
				await confirm.click().catch(() => {});
				await main.page.waitForTimeout(2500);
			}
			console.log("explicit state:", (await main.page.locator("body").innerText()).slice(0, 1600));
			await scrollPanelTo(main.page, "1 proposed edit");
			await capture("rx98-explicit-destination", main.page, panelClip(664));
		}
		if (wanted("rx98-off-local-accept") || wanted("restored-reviewed-wording")) {
			await scrollPanelTo(main.page, "1 proposed edit");
			const editBtn = main.page.getByRole("button", { name: "Edit", exact: true }).first();
			if (await editBtn.count()) {
				await editBtn.click();
				await main.page.waitForTimeout(1500);
				console.log("edit wording:", (await main.page.locator("body").innerText()).slice(0, 1500));
				const wording = main.page.getByLabel("Your wording");
				if (await wording.count()) {
					const current = await wording.inputValue().catch(() => "");
					await wording.fill(current.replace("keyboard users.", "keyboard users, end to end."));
					await main.page.getByRole("button", { name: "Save wording", exact: true }).click();
					await main.page.waitForTimeout(2500);
				}
			}
			const providers = await rpc(main.page, "aiProviders/list", {}).catch(() => []);
			for (const item of providers ?? [])
				await rpc(main.page, "aiProviders/update", { id: item.id, enabled: false }).catch(() => {});
			await rpc(main.page, "aiProviders/update", { id: providerId, enabled: false }).catch(() => {});
			await main.page.reload();
			await waitPageRendered(main.page);
			await main.page
				.getByPlaceholder(/Ask, or describe/)
				.waitFor({ timeout: 30000 })
				.catch(async () => {
					await openAssistant(main.page);
				});
			console.log("off state:", (await main.page.locator("body").innerText()).slice(0, 1800));
			await scrollPanelTo(main.page, "1 proposed edit");
			const accept = main.page.getByRole("button", { name: "Accept", exact: true }).first();
			if (await accept.count()) {
				await accept.click();
				await main.page.waitForTimeout(4000);
			}
			console.log("after accept:", (await main.page.locator("body").innerText()).slice(0, 1800));
			await scrollPanelTo(main.page, "1 proposed edit");
			if (wanted("rx98-off-local-accept")) await capture("rx98-off-local-accept", main.page, panelClip(664));
		}
		if (wanted("restored-reviewed-wording")) {
			const allProviders = await rpc(main.page, "aiProviders/list", {}).catch(() => []);
			for (const item of allProviders ?? [])
				await rpc(main.page, "aiProviders/update", { id: item.id, enabled: true }).catch(() => {});
			await main.page.reload();
			await waitPageRendered(main.page);
			await main.page
				.getByPlaceholder(/Ask, or describe/)
				.waitFor({ timeout: 30000 })
				.catch(async () => {
					await openAssistant(main.page);
				});
			await main.page.waitForTimeout(2000);
			console.log("restored state:", (await main.page.locator("body").innerText()).slice(0, 1800));
			const editHead = main.page.getByText(/Summary · paragraph 1/).first();
			const box = (await editHead.count()) ? await editHead.boundingBox() : null;
			console.log("restored box", box);
			await capture("restored-reviewed-wording", main.page, {
				x: 17,
				y: Math.max(56, Math.round((box?.y ?? 200) - 30)),
				width: 365,
				height: 497,
			});
		}
	}
	if (wanted("report-and-fix")) {
		const { context, page } = await makePage();
		await page.goto("/ats-checker");
		await page.getByText("Try a sample file", { exact: true }).waitFor({ timeout: 60000 });
		await page.waitForTimeout(4000);
		await page
			.locator('input[type="file"]')
			.first()
			.setInputFiles(resolve(root, "apps/web/public/templates/pdf/onyx.pdf"));
		await page.waitForTimeout(6000);
		console.log("ats after click:", (await page.locator("body").innerText()).slice(0, 800));
		await page
			.getByText(/Mostly readable|Reads cleanly|Hard for software/)
			.waitFor({ timeout: 90000 })
			.catch(async () => console.log("ats state:", (await page.locator("body").innerText()).slice(0, 1500)));
		await settle(page);
		await capture("report-and-fix", page);
		await context.close();
	}

	if (wanted("custom-styles-screenshot-1") || wanted("structural-change-set")) {
		const dark = await makePage(1440, 1000, "dark");
		await signup(dark.page, "dark");
		await addProvider(dark.page, "Fictional AI");
		const darkResumeId = await api(dark.page, "POST", "/api/openapi/resumes", {
			name: "Game Developer Resume",
			tags: [],
			withSampleData: true,
		});
		await openBuilder(dark.page, darkResumeId);
		if (wanted("custom-styles-screenshot-1")) {
			await dark.page
				.getByRole("tab", { name: "Design", exact: true })
				.click()
				.catch(async () => {
					await dark.page.getByText("Design", { exact: true }).first().click();
				});
			await dark.page.waitForTimeout(2500);
			await scrollPanelTo(dark.page, "Custom Styles");
			console.log("design panel:", (await dark.page.locator("body").innerText()).slice(0, 1500));
			const head = dark.page.getByText("Custom Styles", { exact: true }).first();
			const box = (await head.count()) ? await head.boundingBox() : null;
			console.log("custom styles box", box);
			await capture(
				"custom-styles-screenshot-1",
				dark.page,
				{ x: 0, y: Math.max(56, Math.round((box?.y ?? 200) - 40)), width: 454, height: 907 },
				true,
			);
		}
		if (wanted("structural-change-set")) {
			setStub("structural");
			await openAssistant(dark.page);
			await send(
				dark.page,
				"Use the headline Senior Designer and add my First Aid certification from Red Cross, April 2024",
			);
			await dark.page
				.getByText(/proposed edit/)
				.first()
				.waitFor({ timeout: 90000 });
			await settle(dark.page);
			console.log("structural panel:", (await dark.page.locator("body").innerText()).slice(0, 1800));
			await scrollPanelTo(dark.page, "1 proposed edit");
			await capture("structural-change-set", dark.page, { x: 0, y: 56, width: 399, height: 500 }, true);
		}
		await dark.context.close();
	}

	if (wanted("rx98-unsent-draft")) {
		await main.page.setViewportSize({ width: 1440, height: 1000 });
		await openBuilder(main.page, resumeId);
		await main.page.keyboard.press("Control+k");
		await main.page.waitForTimeout(1500);
		const input = main.page.locator("input:visible").first();
		await input.fill("Tighten my fictional summary");
		await main.page.waitForTimeout(2000);
		console.log("command bar:", (await main.page.locator("body").innerText()).slice(0, 1200));
		await main.page
			.getByText(/Ask the assistant/)
			.first()
			.click();
		await main.page.waitForTimeout(3000);
		console.log("draft state:", (await main.page.locator("body").innerText()).slice(0, 1200));
		await capture("rx98-unsent-draft", main.page, panelClip(664));
	}
	if (wanted("attachment-removal") || wanted("save-read-posting")) {
		await main.page.setViewportSize({ width: 1440, height: 1000 });
		await openBuilder(main.page, resumeId);
		await openAssistant(main.page);
		if (wanted("attachment-removal")) {
			await main.page.route(/attachments/, async (route) => {
				if (route.request().method() === "DELETE")
					await route.fulfill({ status: 500, contentType: "application/json", body: "{}" });
				else await route.continue();
			});
			const fileInput = main.page.locator('input[type="file"]').last();
			await fileInput.setInputFiles({
				name: "fictional-job-notes.txt",
				mimeType: "text/plain",
				buffer: Buffer.from("Fictional job notes for the accessibility role.\n"),
			});
			await main.page.getByText("fictional-job-notes.txt").waitFor({ timeout: 60000 });
			const box = main.page.getByPlaceholder(/Ask, or describe/).first();
			await box.fill("Use these fictional job notes to tailor my summary");
			await main.page.getByRole("button", { name: /Remove fictional-job-notes/ }).click();
			await main.page.waitForTimeout(3000);
			console.log("attachment state:", (await main.page.locator("body").innerText()).slice(0, 1200));
			await capture("attachment-removal", main.page);
			await main.page.unroute(/attachments/).catch(() => {});
		}
		if (wanted("save-read-posting")) {
			setStub("read-posting");
			await send(main.page, "Read https://jobs.example/fixture-role and save that posting for this resume");
			await main.page.waitForTimeout(12000);
			console.log("posting state:", (await main.page.locator("body").innerText()).slice(0, 2000));
			const save = main.page.getByText("Save and link this resume", { exact: true });
			if (await save.count()) {
				await scrollPanelTo(main.page, "Sources");
				const box = await save.first().boundingBox();
				await capture("save-read-posting", main.page, {
					x: 16,
					y: Math.max(56, Math.round(box.y - 190)),
					width: 367,
					height: 241,
				});
			} else console.log("save-read-posting: save form did not appear");
		}
	}

	if (wanted("ai-agent-tools-screenshot-1") || wanted("using-ai-agent-screenshot-2")) {
		const dark = await makePage(1600, 900, "dark");
		await signup(dark.page, "agent");
		await addProvider(dark.page, "Fictional AI");
		const agentResumeId = await api(dark.page, "POST", "/api/openapi/resumes", {
			name: "Game Developer Resume",
			tags: [],
			withSampleData: true,
		});
		await openBuilder(dark.page, agentResumeId);
		await openAssistant(dark.page);
		if (wanted("using-ai-agent-screenshot-2")) await capture("using-ai-agent-screenshot-2", dark.page);
		if (wanted("ai-agent-tools-screenshot-1")) {
			setStub("propose-summary");
			await send(dark.page, "Tighten the first passage for my review");
			await dark.page
				.getByText(/proposed edit/)
				.first()
				.waitFor({ timeout: 90000 });
			await settle(dark.page);
			await capture("ai-agent-tools-screenshot-1", dark.page);
		}
		await dark.context.close();
	}

	if (wanted("improve-approval")) {
		await main.page.setViewportSize({ width: 1440, height: 1000 });
		await openBuilder(main.page, resumeId);
		await main.page.getByText("Game Developer Resume").first().click();
		await main.page.waitForTimeout(1500);
		await main.page.getByText("Notes", { exact: true }).first().click();
		await main.page.waitForTimeout(2500);
		console.log("notes dialog:", (await main.page.locator("body").innerText()).slice(0, 1200));
		const editor = main.page.locator('[contenteditable="true"]:visible').last();
		await editor.click();
		await main.page.keyboard.type("I maintain reliable services.");
		await main.page.keyboard.press("Control+a");
		await main.page.waitForTimeout(1500);
		const improve = main.page.getByRole("button", { name: /Improve/ }).first();
		console.log("improve buttons:", await main.page.getByRole("button", { name: /Improve/ }).count());
		if (await improve.count()) {
			await improve.click();
			await main.page.waitForTimeout(2500);
			console.log("improve state:", (await main.page.locator("body").innerText()).slice(0, 1500));
			const allow = main.page.getByRole("button", { name: "Allow this operation", exact: true });
			if (await allow.count()) {
				const box = await allow.boundingBox();
				await capture(
					"improve-approval",
					main.page,
					{ x: Math.round(box.x - 330), y: Math.round(box.y - 170), width: 480, height: 242 },
					true,
				);
			}
		}
	}

	if (
		wanted("letter-design-language") ||
		wanted("letter-length-and-design") ||
		wanted("letter-improve-review") ||
		wanted("letter-ai-provenance") ||
		wanted("accepted-writing-sources")
	) {
		const application = await api(main.page, "POST", "/api/openapi/applications", {
			company: "Kiln Studio",
			role: "Senior product designer",
			status: "saved",
		}).catch(() => null);
		const letter = await rpc(main.page, "coverLetters/create", {
			name: "For Kiln Studio · Senior product designer",
			recipient: "Kiln Studio",
			content: "<p>I maintain reliable services.</p><p>I would welcome the chance to discuss your team.</p>",
			resumeId,
			...(application?.id ? { applicationId: application.id } : {}),
		});
		console.log("letter", letter.id);
		if (wanted("letter-design-language")) {
			await main.page.setViewportSize({ width: 1280, height: 1500 });
			await main.page.goto(`/builder/letter/${letter.id}`);
			await main.page.waitForTimeout(6000);
			await waitPageRendered(main.page);
			await main.page.getByText("Design", { exact: true }).first().click();
			await main.page.waitForTimeout(2500);
			console.log("letter design:", (await main.page.locator("body").innerText()).slice(0, 1500));
			const language = main.page.getByText("Language", { exact: true }).first();
			if (await language.count()) {
				await language.click().catch(() => {});
				await main.page.waitForTimeout(1000);
				const german = main.page.getByText(/German|Deutsch/).first();
				if (await german.count()) await german.click().catch(() => {});
				await main.page.waitForTimeout(3000);
			}
			await capture("letter-design-language", main.page);
		}
		if (wanted("letter-length-and-design") || wanted("letter-improve-review") || wanted("letter-ai-provenance")) {
			await main.page.setViewportSize({ width: 1440, height: 1000 });
			await main.page.goto(`/builder/letter/${letter.id}`);
			await main.page.waitForTimeout(6000);
			await waitPageRendered(main.page);
			console.log("letter write:", (await main.page.locator("body").innerText()).slice(0, 1800));
			if (wanted("letter-length-and-design")) {
				const head = main.page.getByText(/For Kiln Studio/).first();
				const box = (await head.count()) ? await head.boundingBox() : null;
				await capture("letter-length-and-design", main.page, {
					x: 16,
					y: Math.max(56, Math.round((box?.y ?? 120) - 20)),
					width: 399,
					height: 103,
				});
			}
			if (wanted("letter-improve-review") || wanted("letter-ai-provenance")) {
				const para = main.page.getByText("I maintain reliable services.").first();
				if (await para.count()) {
					await para.click();
					await main.page.keyboard.press("Control+a");
					await main.page.waitForTimeout(1500);
				}
				const improve = main.page.getByRole("button", { name: /Improve/ }).first();
				console.log("letter improve buttons:", await main.page.getByRole("button", { name: /Improve/ }).count());
				if (await improve.count()) {
					await improve.click();
					await allowSharing(main.page);
					await main.page.waitForTimeout(6000);
					console.log("letter improve state:", (await main.page.locator("body").innerText()).slice(0, 2000));
					if (wanted("letter-improve-review")) {
						const head = main.page.getByText(/Improve this paragraph/).first();
						const box = (await head.count()) ? await head.boundingBox() : null;
						await capture("letter-improve-review", main.page, {
							x: Math.max(0, Math.round((box?.x ?? 20) - 12)),
							y: Math.max(0, Math.round((box?.y ?? 200) - 12)),
							width: 365,
							height: 287,
						});
					}
					if (wanted("letter-ai-provenance")) {
						const replace = main.page.getByRole("button", { name: "Replace", exact: true }).first();
						if (await replace.count()) {
							await replace.click();
							await main.page.waitForTimeout(4000);
						}
						const providers = await rpc(main.page, "aiProviders/list", {}).catch(() => []);
						for (const item of providers ?? [])
							await rpc(main.page, "aiProviders/delete", { id: item.id }).catch(() => {});
						await main.page.reload();
						await main.page.waitForTimeout(6000);
						await waitPageRendered(main.page);
						console.log("letter provenance:", (await main.page.locator("body").innerText()).slice(0, 1800));
						await capture("letter-ai-provenance", main.page, panelClip(675));
					}
				}
			}
		}
		if (wanted("accepted-writing-sources")) {
			await main.page.setViewportSize({ width: 1440, height: 1000 });
			await openBuilder(main.page, resumeId);
			const history = main.page.getByRole("button", { name: /History/ }).first();
			if (await history.count()) await history.click();
			await main.page.waitForTimeout(3000);
			console.log("history sheet:", (await main.page.locator("body").innerText()).slice(0, 1800));
			await capture("accepted-writing-sources", main.page, { x: 1000, y: 0, width: 440, height: 1000 });
		}
	}
} finally {
	console.log(stubLog.join("\n"));
	await browser.close();
	stub.close();
}
