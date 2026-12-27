#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

// Recreate English documentation screenshots from a running local Agent4Jobs instance.
//
//   node tooling/docs/capture-getting-started.mjs --base-url http://localhost:3000 [--block getting-started|guide-2]
//
// The instance must use an isolated database: this script registers a fictional account and creates
// fictional resumes through the public API. It writes *.agent4jobs-candidate.webp files beside the
// originals and never overwrites an original. Review the candidates, then promote them deliberately.
// Requires ffmpeg with libwebp for the final WebP conversion.
const root = resolve(import.meta.dirname, "../..");
const baseArg = process.argv.indexOf("--base-url");
const baseURL = (baseArg >= 0 ? process.argv[baseArg + 1] : process.env.DOCS_CAPTURE_BASE_URL)?.replace(/\/$/, "");
if (!baseURL) throw new Error("Pass --base-url http://localhost:<port> for an isolated local instance.");

const blockArg = process.argv.indexOf("--block");
const block = blockArg >= 0 ? process.argv[blockArg + 1] : "getting-started";
if (!["getting-started", "guide-2"].includes(block)) throw new Error(`Unknown block: ${block}`);

const scenes = [
	{
		name: "editor-overview",
		output: "docs/images/getting-started/editor-overview.agent4jobs-candidate.webp",
		width: 1440,
		height: 1000,
	},
	{
		name: "documents-empty",
		output: "docs/images/getting-started/quickstart/documents-empty.agent4jobs-candidate.webp",
		width: 1440,
		height: 900,
	},
	{
		name: "basics-and-page",
		output: "docs/images/getting-started/quickstart/basics-and-page.agent4jobs-candidate.webp",
		width: 1440,
		height: 1000,
	},
	{
		name: "design-template-gallery",
		output: "docs/images/getting-started/quickstart/design-template-gallery.agent4jobs-candidate.webp",
		width: 1440,
		height: 1000,
	},
	{
		name: "editor-bar-actions",
		output: "docs/images/getting-started/quickstart/editor-bar-actions.agent4jobs-candidate.webp",
		width: 1440,
		height: 56,
		crop: { x: 0, y: 0, width: 1440, height: 56 },
	},
	{
		name: "share-download-tab",
		output: "docs/images/getting-started/quickstart/share-download-tab.agent4jobs-candidate.webp",
		width: 440,
		height: 1000,
		// The original is the full 1440x1000 editor squeezed into the documentation column.
		scale: { width: 440, height: 1000 },
	},
];

const guideScenes = [
	["documents-first-visit", "docs/images/guides/creating-your-first-resume/documents-first-visit", 1440, 900],
	["new-document-language", "docs/images/guides/creating-your-first-resume/new-document-language", 640, 688, "png"],
	["phone-new", "docs/images/guides/creating-your-first-resume/phone-new", 390, 844, "png"],
	["editor-with-basics", "docs/images/guides/creating-your-first-resume/editor-with-basics", 1440, 1000],
	["starter-sections", "docs/images/guides/creating-your-first-resume/starter-sections", 1440, 1000],
	["first-entry", "docs/images/guides/creating-your-first-resume/first-entry", 1440, 1000],
	["download-pdf-button", "docs/images/guides/creating-your-first-resume/download-pdf-button", 1440, 56],
	["basics-card", "docs/images/guides/filling-in-your-details/basics-card", 1440, 1000],
	["photo-upload-error", "docs/images/guides/career/photo-upload-error", 1280, 720, "png"],
	["photo-popover", "docs/images/guides/filling-in-your-details/photo-popover", 360, 552],
	["crop-picture-dialog", "docs/images/guides/filling-in-your-details/crop-picture-dialog", 480, 492],
	["summary-editor", "docs/images/guides/filling-in-your-details/summary-editor", 341, 288],
	["document-menu", "docs/images/guides/editor-overview/document-menu", 240, 494],
	["zoom-bar", "docs/images/guides/editor-overview/zoom-bar", 200, 42],
	["offline-save-status", "docs/images/guides/editor-overview/offline-save-status", 1440, 1000],
	["locked-document", "docs/images/guides/editor-overview/locked-document", 1440, 1000],
].map(([name, path, width, height, format = "webp"]) => ({
	...(name === "summary-editor" ? { scale: { width: 341, height: 288 } } : {}),
	...(name === "document-menu" ? { scale: { width: 240, height: 494 } } : {}),
	...(name === "crop-picture-dialog" ? { scale: { width: 480, height: 492 } } : {}),
	name,
	output: `${path}.agent4jobs-candidate.${format}`,
	width,
	height,
	format,
}));
const guideScene = Object.fromEntries(guideScenes.map((scene) => [scene.name, scene]));

const id = (prefix, index) => `019bef5a-93e4-7746-ad39-${prefix}${String(index).padStart(8, "0")}`;

function alexData(data) {
	const experience = structuredClone(data.sections.experience.items[0]);
	const education = structuredClone(data.sections.education.items[0]);
	const skill = structuredClone(data.sections.skills.items[0]);
	const language = structuredClone(data.sections.languages.items[0]);

	data.picture = { ...data.picture, hidden: true, url: "" };
	data.basics = {
		name: "Alex Morgan",
		headline: "Senior product designer",
		email: "alex@example.com",
		phone: "+351 912 345 678",
		location: "Lisbon, Portugal",
		website: { url: "https://alex.example.test", label: "alex.site" },
		customFields: [],
	};
	data.summary = {
		...data.summary,
		hidden: false,
		content:
			"<p>Senior product designer with seven years in business software. I work on onboarding and design systems, and I start from what customers say and do rather than from what a team assumes. At Northwind Labs I lead onboarding and the design system; before that I designed checkout and invoicing for retail clients at Harbour Studio. I am most useful where research, interaction design and engineering meet, and I stay with the work after launch.</p>",
	};
	for (const section of Object.values(data.sections)) {
		section.hidden = true;
		section.items = [];
	}
	data.sections.experience = {
		...data.sections.experience,
		hidden: false,
		items: [
			{
				...experience,
				id: id("a100", 1),
				hidden: false,
				company: "Northwind Labs",
				position: "Senior product designer",
				location: "Lisbon",
				period: "March 2022 - Present",
				dates: { start: "2022-03", end: null, present: true },
				website: { url: "", label: "", inlineLink: false },
				roles: [],
				description:
					"<ul><li><p>Created a design system used by six product teams.</p></li><li><p>Redesigned onboarding, which lifted activation from 41% to 58%.</p></li><li><p>Run more than 40 customer interviews a year.</p></li><li><p>Plan each quarter's design work with the product and engineering leads.</p></li></ul>",
			},
			{
				...experience,
				id: id("a100", 2),
				hidden: false,
				company: "Harbour Studio",
				position: "Product designer",
				location: "Porto",
				period: "June 2019 - February 2022",
				dates: { start: "2019-06", end: "2022-02", present: false },
				website: { url: "", label: "", inlineLink: false },
				roles: [],
				description:
					"<ul><li><p>Designed checkout and invoicing for 30 retail clients; completed payments rose 12%.</p></li><li><p>Tested each release with shop owners before it shipped.</p></li></ul>",
			},
		],
	};
	data.sections.education = {
		...data.sections.education,
		hidden: false,
		items: [
			{
				...education,
				id: id("a200", 1),
				hidden: false,
				school: "University of Porto",
				degree: "Master's degree",
				area: "Multimedia design",
				grade: "",
				location: "",
				period: "2017 - 2019",
				dates: { start: "2017", end: "2019", present: false },
				website: { url: "", label: "", inlineLink: false },
				description: "",
			},
		],
	};
	data.sections.skills = {
		...data.sections.skills,
		hidden: false,
		layout: "default",
		keywordLayout: "inline",
		items: [
			"Design systems",
			"Interaction design",
			"Product design",
			"Accessibility",
			"User research",
			"Figma",
			"Prototyping",
			"Workshop facilitation",
		].map((name, index) => ({
			...skill,
			id: id("a300", index + 1),
			hidden: false,
			icon: "",
			iconColor: "",
			name,
			proficiency: "",
			level: 0,
			keywords: [],
		})),
	};
	data.sections.languages = {
		...data.sections.languages,
		hidden: false,
		items: [
			{ ...language, id: id("a400", 1), hidden: false, language: "English", fluency: "Native", level: 5 },
			{ ...language, id: id("a400", 2), hidden: false, language: "Portuguese", fluency: "Professional", level: 4 },
		],
	};
	data.customSections = [];
	data.metadata = {
		...data.metadata,
		template: "onyx",
		layout: {
			sidebarWidth: 35,
			pages: [
				{
					fullWidth: true,
					main: ["summary", "experience", "education", "skills", "languages"],
					sidebar: [],
				},
			],
		},
		page: {
			...data.metadata.page,
			gapX: 4,
			gapY: 6,
			marginX: 14,
			marginY: 12,
			format: "a4",
			locale: "en-GB",
			hideIcons: false,
			hideSectionIcons: true,
		},
		design: {
			...data.metadata.design,
			colors: {
				primary: "rgba(22, 101, 52, 1)",
				text: "rgba(0, 0, 0, 1)",
				background: "rgba(255, 255, 255, 1)",
			},
			level: { icon: "star", type: "hidden" },
		},
		typography: {
			body: { fontFamily: "IBM Plex Serif", fontWeights: ["400", "500"], fontSize: 10, lineHeight: 1.5 },
			heading: { fontFamily: "IBM Plex Serif", fontWeights: ["600"], fontSize: 14, lineHeight: 1.5 },
		},
		notes: "",
		styleRules: [],
	};
	return data;
}

async function audit(page, scene) {
	const findings = await page.evaluate(() => {
		const visible = (element) => {
			const style = getComputedStyle(element);
			const rect = element.getBoundingClientRect();
			return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
		};
		const values = [document.title];
		for (const element of document.querySelectorAll("body *")) {
			if (!visible(element)) continue;
			if (element.children.length === 0 && element.textContent?.trim()) values.push(element.textContent.trim());
			for (const attribute of ["aria-label", "title", "alt", "placeholder", "href", "src", "value"]) {
				const value = element.getAttribute(attribute);
				if (value) values.push(value);
			}
		}
		const patterns = [/Reactive Resume/i, /reactive-resume/i, /rxresu/i, /\bRx\b/];
		return [...new Set(values.filter((value) => patterns.some((pattern) => pattern.test(value))))];
	});
	if (findings.length) throw new Error(`${scene}: brand audit failed: ${findings.join(" | ")}`);
	console.log(`${scene}: brand audit clean`);
}

async function settle(page) {
	await page.evaluate(async () => {
		await document.fonts.ready;
		await new Promise((resolveFrame) => requestAnimationFrame(() => requestAnimationFrame(resolveFrame)));
	});
	await page.waitForTimeout(750);
}

function convert(png, scene) {
	const output = resolve(root, scene.output);
	if (scene.format === "png" && !scene.crop && !scene.scale) {
		copyFileSync(png, output);
		console.log(`${scene.name}: ${scene.output} (${scene.width}x${scene.height})`);
		return;
	}
	const filters = [];
	if (scene.crop) filters.push(`crop=${scene.crop.width}:${scene.crop.height}:${scene.crop.x}:${scene.crop.y}`);
	if (scene.scale) filters.push(`scale=${scene.scale.width}:${scene.scale.height}:flags=lanczos`);
	execFileSync(
		"ffmpeg",
		[
			"-y",
			"-loglevel",
			"error",
			"-i",
			png,
			...(filters.length ? ["-vf", filters.join(",")] : []),
			...(scene.format === "png" ? ["-c:v", "png"] : ["-c:v", "libwebp", "-quality", "82"]),
			"-frames:v",
			"1",
			output,
		],
		{ stdio: "inherit" },
	);
	console.log(`${scene.name}: ${scene.output} (${scene.width}x${scene.height})`);
}

const browser = await chromium.launch();
const context = await browser.newContext({
	baseURL,
	viewport: { width: 1440, height: 1000 },
	deviceScaleFactor: 1,
	locale: "en-US",
	timezoneId: "Europe/Lisbon",
	colorScheme: "light",
	reducedMotion: "reduce",
	userAgent:
		"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
});
await context.addInitScript(() => Object.defineProperty(navigator, "platform", { get: () => "MacIntel" }));
const page = await context.newPage();
// Google Fonts is unreachable from some local capture environments. Serve the two families this
// scene uses from files already shipped in the repository; unknown font requests still fail loudly.
const localFonts = new Map();
for (const font of JSON.parse(readFileSync(resolve(root, "packages/fonts/src/webfontlist.json"), "utf8"))) {
	if (font.family === "IBM Plex Serif") {
		for (const [weight, url] of Object.entries(font.files)) {
			const file = Number.parseInt(weight, 10) <= 400 ? "ibm-plex-serif-400.ttf" : "ibm-plex-serif-600.ttf";
			localFonts.set(new URL(url).pathname, resolve(root, "apps/web/public/fonts", file));
		}
	}
	if (font.family === "Source Serif 4") {
		for (const url of Object.values(font.files))
			localFonts.set(new URL(url).pathname, resolve(root, "apps/web/public/fonts/ibm-plex-serif-400.ttf"));
	}
	if (font.family === "Source Sans 3") {
		for (const url of Object.values(font.files))
			localFonts.set(new URL(url).pathname, resolve(root, "apps/web/public/fonts/fira-sans-condensed-500.ttf"));
	}
	if (font.family === "Fira Sans Condensed") {
		for (const url of Object.values(font.files))
			localFonts.set(new URL(url).pathname, resolve(root, "apps/web/public/fonts/fira-sans-condensed-500.ttf"));
	}
}
const routeLocalFonts = (targetPage) =>
	targetPage.route(/https:\/\/fonts\.gstatic\.(com|cn)\/.*/, (route) => {
		const file = localFonts.get(new URL(route.request().url()).pathname);
		if (!file) return route.abort("blockedbyclient");
		return route.fulfill({ path: file, contentType: "font/ttf", headers: { "access-control-allow-origin": "*" } });
	});
await routeLocalFonts(page);
const work = mkdtempSync(resolve(tmpdir(), "agent4jobs-docs-capture-"));

try {
	const capture = async (scene, targetPage, clip) => {
		await audit(targetPage, scene.name);
		const png = resolve(work, `${scene.name}.png`);
		await targetPage.screenshot({ path: png, animations: "disabled", ...(clip ? { clip } : {}) });
		convert(png, scene);
	};

	const captureGuideBlock = async () => {
		const makeContext = async ({
			width = 1440,
			height = 1000,
			locale = "en-US",
			timezoneId = "Europe/Lisbon",
		} = {}) => {
			const context = await browser.newContext({
				baseURL,
				viewport: { width, height },
				deviceScaleFactor: 1,
				locale,
				timezoneId,
				colorScheme: "light",
				reducedMotion: "reduce",
				userAgent:
					"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
			});
			await context.addInitScript(() => Object.defineProperty(navigator, "platform", { get: () => "MacIntel" }));
			const targetPage = await context.newPage();
			await routeLocalFonts(targetPage);
			return { context, page: targetPage };
		};
		const signup = async (targetPage, name, email, username) => {
			const response = await targetPage.request.post("/api/auth/sign-up/email", {
				headers: { origin: baseURL, referer: `${baseURL}/auth/register` },
				data: {
					name,
					email,
					password: "docs-capture-only-password",
					username,
					displayUsername: username,
					callbackURL: "/dashboard",
				},
			});
			if (!response.ok()) throw new Error(`Sign-up failed (${response.status()}): ${await response.text()}`);
		};
		const createResume = async (targetPage, name, withSampleData) => {
			const response = await targetPage.request.post("/api/openapi/resumes", {
				data: { name, tags: [], withSampleData },
			});
			if (!response.ok()) throw new Error(`Resume creation failed (${response.status()}): ${await response.text()}`);
			return response.json();
		};
		const updateResume = async (targetPage, resumeId, name, mutate, extra = {}) => {
			const response = await targetPage.request.get(`/api/openapi/resumes/${resumeId}`);
			if (!response.ok()) throw new Error(`Resume read failed (${response.status()})`);
			const saved = await response.json();
			const data = mutate(saved.data);
			const updated = await targetPage.request.put(`/api/openapi/resumes/${resumeId}`, {
				data: { name, data, ...extra },
			});
			if (!updated.ok()) throw new Error(`Resume update failed (${updated.status()}): ${await updated.text()}`);
		};
		const sampleData = (data) => {
			data.basics.email = "david.kowalski@example.test";
			data.basics.website = { url: "https://portfolio.example.test", label: "portfolio.example.test" };
			data.basics.customFields = [];
			data.sections.profiles.hidden = true;
			data.picture.size = 80;
			return data;
		};
		const openEditor = async (targetPage, resumeId, name) => {
			await targetPage.goto(`/builder/${resumeId}`);
			await targetPage.getByRole("tab", { name: "Write", exact: true }).waitFor();
			await targetPage.locator(`text=${name} >> visible=true`).first().waitFor();
			await targetPage.waitForFunction(() => !document.body.innerText.includes("Loading page"), null, {
				timeout: 30_000,
			});
			const retryFonts = targetPage.getByRole("button", { name: "Try again", exact: true });
			if (await retryFonts.isVisible().catch(() => false)) {
				await retryFonts.click();
				await targetPage.waitForFunction(() => !document.body.innerText.includes("Fonts could not be loaded"), null, {
					timeout: 30_000,
				});
			}
			await settle(targetPage);
		};
		const clipOf = async (locator, width, height, offsetX = 0, offsetY = 0) => {
			const box = await locator.boundingBox();
			if (!box) throw new Error("Capture target has no bounding box");
			console.log(`clip target ${JSON.stringify(box)} -> ${width}x${height}`);
			return { x: Math.round(box.x + offsetX), y: Math.round(box.y + offsetY), width, height };
		};

		// Alex Morgan: empty Documents, new-document dialogs, Basics, first entry and Summary.
		const alex = await makeContext({ height: 900, locale: "en-US", timezoneId: "Europe/London" });
		await signup(alex.page, "Alex Morgan", "alex.morgan@example.test", "alex");
		await alex.page.goto("/dashboard/documents");
		await alex.page.getByRole("heading", { name: "Documents", exact: true }).waitFor();
		await alex.page.getByText("Agent4Jobs Resume", { exact: true }).waitFor();
		await settle(alex.page);
		await capture(guideScene["documents-first-visit"], alex.page);

		const alexResumeId = await createResume(alex.page, "Product designer", true);
		await updateResume(alex.page, alexResumeId, "Product designer", alexData, {
			slug: "product-designer",
			isPublic: true,
		});
		await alex.page.setViewportSize({ width: 1440, height: 1000 });
		await alex.page.clock.setFixedTime(Date.now() + 16 * 60 * 1000);
		await alex.page.goto("/dashboard/documents");
		await alex.page.getByRole("button", { name: "New document", exact: true }).first().click();
		const dialog = alex.page.getByRole("dialog", { name: "New document", exact: true });
		await dialog.waitFor();
		await dialog.getByRole("button", { name: /More options/ }).click();
		await dialog.getByText("Resume language", { exact: true }).waitFor({ state: "attached" });
		await dialog.getByRole("combobox").first().click();
		await alex.page.getByText("British English", { exact: true }).first().click();
		await dialog.evaluate((element) => {
			element.scrollTop = element.scrollHeight;
		});
		await settle(alex.page);
		const dialogBox = await dialog.boundingBox();
		console.log(`new document dialog ${JSON.stringify(dialogBox)}`);
		await capture(guideScene["new-document-language"], alex.page, {
			x: Math.round(dialogBox.x + dialogBox.width / 2 - 320),
			y: Math.max(0, Math.round(dialogBox.y)),
			width: 640,
			height: 688,
		});
		await alex.page.keyboard.press("Escape");
		await alex.page.clock.setFixedTime(Date.now());

		await openEditor(alex.page, alexResumeId, "Alex Morgan");
		await alex.page
			.getByRole("button", { name: /^Basics\b/ })
			.first()
			.click();
		await alex.page.getByLabel("Full name", { exact: true }).waitFor();
		await alex.page.mouse.move(720, 500);
		await settle(alex.page);
		await capture(guideScene["editor-with-basics"], alex.page);
		await capture(guideScene["basics-card"], alex.page);
		await capture(guideScene["download-pdf-button"], alex.page, { x: 0, y: 0, width: 1440, height: 56 });

		await alex.page.getByRole("button", { name: "Sections", exact: true }).click();
		await alex.page
			.getByRole("button", { name: /^Summary\b/ })
			.first()
			.click();
		await alex.page.getByText("Senior product designer with seven years", { exact: false }).first().waitFor();
		await settle(alex.page);
		await capture(guideScene["summary-editor"], alex.page, { x: 0, y: 56, width: 399, height: 337 });

		await alex.page.getByRole("button", { name: "Sections", exact: true }).click();
		await alex.page
			.getByRole("button", { name: /^Experience\b/ })
			.first()
			.click();
		await alex.page.getByRole("button", { name: "Add entry", exact: true }).waitFor();
		await alex.page.locator('[role="listitem"]').filter({ hasText: "Northwind Labs" }).first().click();
		await alex.page.getByLabel("Company", { exact: true }).waitFor();
		await alex.page.mouse.move(720, 500);
		await settle(alex.page);
		await capture(guideScene["first-entry"], alex.page);
		await alex.context.close();

		// Phone new-document sheet, same fictional account data in a fresh context.
		const phone = await makeContext({ width: 390, height: 844, locale: "en-US", timezoneId: "Europe/London" });
		await signup(phone.page, "Alex Morgan", "alex.phone@example.test", "alex-phone");
		const phoneResumeId = await createResume(phone.page, "Product designer", true);
		await updateResume(phone.page, phoneResumeId, "Product designer", alexData, {
			slug: "product-designer",
			isPublic: true,
		});
		await phone.page.clock.setFixedTime(Date.now() + 16 * 60 * 1000);
		await phone.page.goto("/dashboard/documents");
		await phone.page.getByRole("button", { name: "New document", exact: true }).first().click();
		const phoneDialog = phone.page.getByRole("dialog", { name: "New document", exact: true });
		await phoneDialog.waitFor();
		await phoneDialog.getByRole("button", { name: /More options/ }).click();
		await phoneDialog.getByRole("combobox").first().click();
		await phone.page.getByText("British English", { exact: true }).first().click();
		await phoneDialog.getByRole("button", { name: /More options/ }).click();
		await settle(phone.page);
		await capture(guideScene["phone-new"], phone.page);
		await phone.context.close();

		// David Kowalski sample: starter outline, photo controls, menu, zoom, offline and locked states.
		const david = await makeContext();
		await signup(david.page, "David Kowalski", "david.kowalski@example.test", "david-kowalski");
		const blankId = await createResume(david.page, "First Resume", false);
		await openEditor(david.page, blankId, "David Kowalski");
		await settle(david.page);
		await capture(guideScene["starter-sections"], david.page);

		const sampleId = await createResume(david.page, "Game Developer Resume", true);
		await updateResume(david.page, sampleId, "Game Developer Resume", sampleData);
		await openEditor(david.page, sampleId, "David Kowalski");
		await david.page.getByText(/Page 1 of 3/).waitFor({ timeout: 30_000 });
		await david.page
			.getByRole("button", { name: /^Basics\b/ })
			.first()
			.click();
		await david.page.getByLabel("Full name", { exact: true }).waitFor();
		await david.page
			.getByLabel("Upload photo", { exact: true })
			.setInputFiles(resolve(root, "apps/web/public/photos/sample-picture.jpg"));
		const cropDialog = david.page.getByRole("dialog", { name: "Crop photo", exact: true });
		await cropDialog.waitFor();
		await settle(david.page);
		await capture(guideScene["crop-picture-dialog"], david.page, await clipOf(cropDialog, 480, 456));
		await cropDialog.getByRole("button", { name: "Skip and upload", exact: true }).click();
		await david.page.getByText("Photo added", { exact: true }).waitFor({ timeout: 30_000 });
		await david.page.getByRole("button", { name: "Edit", exact: true }).click();
		const popover = david.page.locator('[data-slot="popover-content"]').last();
		await popover.waitFor();
		await settle(david.page);
		await capture(guideScene["photo-popover"], david.page, await clipOf(popover, 360, 552));
		await david.page.keyboard.press("Escape");

		await david.page
			.getByRole("button", { name: /Game Developer Resume/ })
			.first()
			.click();
		const menu = david.page.locator('[data-slot="dropdown-menu-content"]').last();
		await menu.waitFor();
		await settle(david.page);
		await capture(guideScene["document-menu"], david.page, await clipOf(menu, 248, 469));
		await david.page.keyboard.press("Escape");

		const zoom = david.page.getByRole("button", { name: /Fit|100%/ }).last();
		const zoomBar = zoom.locator("xpath=ancestor::*[contains(@class,'rounded')][1]");
		await capture(guideScene["zoom-bar"], david.page, await clipOf(zoomBar, 200, 42, -36, -1));

		await david.context.setOffline(true);
		const headline = david.page.getByLabel("Headline", { exact: true });
		await headline.fill("Game Developer | Unity & Unreal Engine Specialist — offline edit");
		await david.page
			.getByText(/Offline · saved on this device/)
			.last()
			.waitFor({ timeout: 30_000 });
		await david.page.mouse.move(720, 500);
		await settle(david.page);
		await capture(guideScene["offline-save-status"], david.page);
		await david.context.setOffline(false);
		await david.page.waitForTimeout(1500);
		await headline.fill("Game Developer | Unity & Unreal Engine Specialist");
		await david.page.waitForTimeout(1500);
		await openEditor(david.page, sampleId, "David Kowalski");
		await david.page
			.getByRole("button", { name: /^Basics\b/ })
			.first()
			.click();
		await david.page.getByLabel("Full name", { exact: true }).waitFor();

		await david.page
			.getByRole("button", { name: /Game Developer Resume/ })
			.first()
			.click();
		await david.page.getByRole("menuitem", { name: "Lock editing", exact: true }).click();
		await david.page.waitForTimeout(1500);
		await openEditor(david.page, sampleId, "David Kowalski");
		await david.page
			.getByText(/Locked\. Unlock to edit\./)
			.last()
			.waitFor();
		await david.page.mouse.move(720, 500);
		await settle(david.page);
		await capture(guideScene["locked-document"], david.page);
		await david.context.close();

		// German unreadable-photo error with an existing fictional red photo.
		const morgan = await makeContext({ width: 1280, height: 720, locale: "de-DE", timezoneId: "Europe/Berlin" });
		await signup(morgan.page, "Morgan Vale", "morgan.vale@example.test", "morgan-vale");
		const morganId = await createResume(morgan.page, "Morgan Vale", false);
		await morgan.page.goto(`/builder/${morganId}`);
		await morgan.page.getByRole("tab", { name: "Schreiben", exact: true }).waitFor();
		await morgan.page
			.getByRole("button", { name: /^Grunddaten\b/ })
			.first()
			.click();
		await morgan.page.getByLabel("Vollständiger Name", { exact: true }).waitFor();
		const redPng = resolve(work, "red-photo.png");
		execFileSync("ffmpeg", [
			"-y",
			"-loglevel",
			"error",
			"-f",
			"lavfi",
			"-i",
			"color=c=red:s=400x400",
			"-frames:v",
			"1",
			redPng,
		]);
		await morgan.page.getByLabel("Foto hochladen", { exact: true }).setInputFiles(redPng);
		const germanCrop = morgan.page.getByRole("dialog", { name: "Foto zuschneiden", exact: true });
		await germanCrop.waitFor();
		await germanCrop.getByRole("button", { name: "Überspringen und hochladen", exact: true }).click();
		await morgan.page.getByRole("button", { name: "Bearbeiten", exact: true }).waitFor({ timeout: 30_000 });
		await morgan.page.getByRole("button", { name: "Bearbeiten", exact: true }).click();
		await morgan.page.locator('[data-slot="popover-content"]').last().waitFor();
		const invalid = resolve(work, "not-a-photo.png");
		writeFileSync(invalid, "not an image");
		await morgan.page.getByLabel("Foto hochladen", { exact: true }).setInputFiles(invalid);
		await morgan.page.getByText(/Diese Datei ist kein lesbares Bild/).waitFor();
		await settle(morgan.page);
		await capture(guideScene["photo-upload-error"], morgan.page);
		await morgan.context.close();
	};

	if (block === "guide-2") await captureGuideBlock();
	else {
		const signup = await page.request.post("/api/auth/sign-up/email", {
			headers: { origin: baseURL, referer: `${baseURL}/auth/register` },
			data: {
				name: "Alex Morgan",
				email: "alex.morgan@example.test",
				password: "docs-capture-only-password",
				username: "alex",
				displayUsername: "alex",
				callbackURL: "/dashboard",
			},
		});
		if (!signup.ok()) throw new Error(`Sign-up failed (${signup.status()}): ${await signup.text()}`);

		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto("/dashboard/documents");
		await page.getByRole("heading", { name: "Documents", exact: true }).waitFor();
		await page.getByText("Agent4Jobs Resume", { exact: true }).waitFor();
		await settle(page);
		await capture(scenes[1], page);
		await page.setViewportSize({ width: 1440, height: 1000 });

		const created = await page.request.post("/api/openapi/resumes", {
			data: { name: "Product designer", tags: [], withSampleData: true },
		});
		if (!created.ok()) throw new Error(`Resume creation failed (${created.status()}): ${await created.text()}`);
		const resumeId = await created.json();
		const savedResponse = await page.request.get(`/api/openapi/resumes/${resumeId}`);
		if (!savedResponse.ok()) throw new Error(`Resume read failed (${savedResponse.status()})`);
		const saved = await savedResponse.json();
		const updated = await page.request.put(`/api/openapi/resumes/${resumeId}`, {
			data: { name: "Product designer", slug: "product-designer", isPublic: true, data: alexData(saved.data) },
		});
		if (!updated.ok()) throw new Error(`Resume update failed (${updated.status()}): ${await updated.text()}`);

		await page.goto(`/builder/${resumeId}`);
		await page.getByRole("tab", { name: "Write", exact: true }).waitFor();
		await page.locator("text=Alex Morgan >> visible=true").first().waitFor();
		await page.getByText("Page 1 of 1 · A4", { exact: true }).waitFor({ timeout: 30_000 });
		await settle(page);

		// Basics beside the rendered page.
		await page
			.getByRole("button", { name: /^Basics\b/ })
			.first()
			.click();
		await page.getByLabel("Full name", { exact: true }).waitFor();
		await page.mouse.move(720, 500);
		await settle(page);
		await capture(scenes[2], page);

		// The same editor bar, cropped to the original strip.
		await capture(scenes[4], page);

		// Download formats menu over the Write outline, as in the original.
		await page.getByRole("button", { name: "Sections", exact: true }).click();
		await page.getByRole("button", { name: "More download formats", exact: true }).click();
		await page.getByRole("dialog", { name: "Download", exact: true }).waitFor();
		await page.mouse.move(720, 500);
		await settle(page);
		await capture(scenes[5], page);
		await page.keyboard.press("Escape");

		// Design > Template, with Onyx current and its detail card over the canvas.
		await page.getByRole("tab", { name: "Design", exact: true }).click();
		await page
			.getByRole("button", { name: /^Template\b/ })
			.first()
			.click();
		await page.getByRole("searchbox", { name: "Filter templates" }).waitFor();
		await page.getByRole("button", { name: "Preview Onyx", exact: true }).waitFor();
		await page.waitForFunction(() => [...document.images].every((image) => image.complete && image.naturalWidth > 0));
		await page.mouse.move(720, 500);
		await settle(page);
		await capture(scenes[3], page);
		// Editor overview: the built-in sample, with fictional contact details and the original zoom.
		const editorContext = await browser.newContext({
			baseURL,
			viewport: { width: 1440, height: 1000 },
			deviceScaleFactor: 1,
			locale: "en-US",
			timezoneId: "Europe/Lisbon",
			colorScheme: "light",
			reducedMotion: "reduce",
		});
		await editorContext.addInitScript(() => Object.defineProperty(navigator, "platform", { get: () => "MacIntel" }));
		const editorPage = await editorContext.newPage();
		await routeLocalFonts(editorPage);
		const editorSignup = await editorPage.request.post("/api/auth/sign-up/email", {
			headers: { origin: baseURL, referer: `${baseURL}/auth/register` },
			data: {
				name: "David Kowalski",
				email: "david.kowalski@example.test",
				password: "docs-capture-only-password",
				username: "david-kowalski",
				displayUsername: "david-kowalski",
				callbackURL: "/dashboard",
			},
		});
		if (!editorSignup.ok()) throw new Error(`Editor sign-up failed (${editorSignup.status()})`);
		const editorCreated = await editorPage.request.post("/api/openapi/resumes", {
			data: { name: "Game Developer Resume", tags: [], withSampleData: true },
		});
		if (!editorCreated.ok()) throw new Error(`Editor resume creation failed (${editorCreated.status()})`);
		const editorResumeId = await editorCreated.json();
		const editorSaved = await (await editorPage.request.get(`/api/openapi/resumes/${editorResumeId}`)).json();
		editorSaved.data.basics.email = "david.kowalski@example.test";
		editorSaved.data.basics.website = { url: "https://portfolio.example.test", label: "portfolio.example.test" };
		editorSaved.data.basics.customFields = [];
		editorSaved.data.sections.profiles.hidden = true;
		const editorUpdated = await editorPage.request.put(`/api/openapi/resumes/${editorResumeId}`, {
			data: { name: "Game Developer Resume", data: editorSaved.data },
		});
		if (!editorUpdated.ok()) throw new Error(`Editor resume update failed (${editorUpdated.status()})`);
		await editorPage.goto(`/builder/${editorResumeId}`);
		await editorPage.getByRole("tab", { name: "Write", exact: true }).waitFor();
		await editorPage
			.getByRole("button", { name: /^Basics\b/ })
			.first()
			.click();
		await editorPage.getByLabel("Full name", { exact: true }).waitFor();
		await editorPage.getByText(/Page 1 of 3/).waitFor({ timeout: 30_000 });
		for (let attempt = 0; attempt < 12; attempt++) {
			if (await editorPage.getByText("140%", { exact: true }).isVisible()) break;
			await editorPage.getByRole("button", { name: /zoom in/i }).click();
			await editorPage.waitForTimeout(150);
		}
		await editorPage.getByText("140%", { exact: true }).waitFor();
		await editorPage.mouse.move(720, 500);
		await settle(editorPage);
		await capture(scenes[0], editorPage);
		await editorContext.close();
	}
} finally {
	await browser.close();
	rmSync(work, { recursive: true, force: true });
}
