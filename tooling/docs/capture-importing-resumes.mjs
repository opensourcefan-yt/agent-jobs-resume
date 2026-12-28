#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

// Recreate English importing-resumes documentation screenshots from an isolated local Agent4Jobs instance.
// Writes *.agent4jobs-candidate.* beside originals; review, then promote deliberately.
const root = resolve(import.meta.dirname, "../..");
const baseArg = process.argv.indexOf("--base-url");
const baseURL = (baseArg >= 0 ? process.argv[baseArg + 1] : process.env.DOCS_CAPTURE_BASE_URL)?.replace(/\/$/, "");
if (!baseURL) throw new Error("Pass --base-url http://localhost:<port>");
const suffix = process.env.DOCS_CAPTURE_SUFFIX ?? Date.now().toString(36);

const scenes = Object.fromEntries(
	[
		["dropped-import-language", "docs/images/guides/importing-resumes/dropped-import-language", 640, 274, "png"],
		["pdf-review", "docs/images/guides/importing-resumes/pdf-review", 640, 242, "png"],
		["import-finished", "docs/images/guides/importing-resumes/import-finished", 640, 358, "webp"],
		["new-loading", "docs/images/guides/importing-resumes/new-loading", 640, 556, "png"],
		["new-lookup-error", "docs/images/guides/importing-resumes/new-lookup-error", 640, 556, "png"],
		["ai-import-history", "docs/images/guides/importing-resumes/ai-import-history", 440, 1000, "png"],
		["imported-from-note", "docs/images/guides/importing-resumes/imported-from-note", 1440, 1000, "webp"],
		["import-word-needs-ai", "docs/images/guides/importing-resumes/import-word-needs-ai", 640, 234, "webp"],
	].map(([name, path, width, height, format]) => [
		name,
		{ name, output: `${path}.agent4jobs-candidate.${format}`, width, height, format },
	]),
);

const browser = await chromium.launch();
const work = mkdtempSync(resolve(tmpdir(), "agent4jobs-importing-"));
const localFonts = new Map();
for (const font of JSON.parse(readFileSync(resolve(root, "packages/fonts/src/webfontlist.json"), "utf8"))) {
	if (font.family === "IBM Plex Serif")
		for (const [weight, url] of Object.entries(font.files))
			localFonts.set(
				new URL(url).pathname,
				resolve(
					root,
					"apps/web/public/fonts",
					Number(weight) <= 400 ? "ibm-plex-serif-400.ttf" : "ibm-plex-serif-600.ttf",
				),
			);
	if (font.family === "Source Serif 4")
		for (const url of Object.values(font.files))
			localFonts.set(new URL(url).pathname, resolve(root, "apps/web/public/fonts/ibm-plex-serif-400.ttf"));
	if (["Source Sans 3", "Fira Sans Condensed"].includes(font.family))
		for (const url of Object.values(font.files))
			localFonts.set(new URL(url).pathname, resolve(root, "apps/web/public/fonts/fira-sans-condensed-500.ttf"));
}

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
			for (const a of ["aria-label", "title", "alt", "placeholder", "href", "src", "value"]) {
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
async function capture(scene, page, clip, scale = false) {
	await audit(page, scene.name, clip);
	const png = resolve(work, `${scene.name}.png`);
	await page.screenshot({ path: png, animations: "disabled", ...(clip ? { clip } : {}) });
	convert(png, scene, scale);
}
async function makePage(width = 1440, height = 1000) {
	const context = await browser.newContext({
		baseURL,
		viewport: { width, height },
		deviceScaleFactor: 1,
		locale: "en-US",
		timezoneId: "Europe/London",
		colorScheme: "light",
		reducedMotion: "reduce",
		userAgent:
			"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
	});
	const page = await context.newPage();
	await page.route(/https:\/\/fonts\.gstatic\.(com|cn)\/.*/, (route) => {
		const file = localFonts.get(new URL(route.request().url()).pathname);
		return file
			? route.fulfill({ path: file, contentType: "font/ttf", headers: { "access-control-allow-origin": "*" } })
			: route.abort();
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
}
try {
	const jsonResume = {
		basics: {
			name: "Fictional Resume",
			label: "Product designer",
			email: "fictional@example.test",
			phone: "+1 555 0100",
			summary: "Fictional product designer.",
			location: { city: "Seattle", region: "WA" },
			profiles: [{ network: "Portfolio", username: "fictional", url: "https://example.test" }],
		},
		work: [
			{
				name: "Kin Studio",
				position: "Senior product designer",
				startDate: "2021-03",
				summary: "Design systems.",
				highlights: ["Shipped fictional work"],
			},
		],
		education: [
			{
				institution: "University of Washington",
				area: "Design",
				studyType: "Bachelor",
				startDate: "2014",
				endDate: "2018",
			},
		],
		skills: [{ name: "Product design", keywords: ["Research", "Systems"] }],
		languages: [{ language: "English", fluency: "Native" }],
		projects: [{ name: "Fictional project", description: "A fictional project." }],
	};
	const jsonFile = {
		name: "Fictional-Resume.json",
		mimeType: "application/json",
		buffer: Buffer.from(JSON.stringify(jsonResume)),
	};

	// Dropped-file language choice, finished import and editor note.
	{
		const { context, page } = await makePage(1024, 900);
		await signup(page, "import");
		await page.goto("/dashboard/documents");
		await page.waitForTimeout(3000);
		await page
			.locator('input[type="file"]')
			.first()
			.setInputFiles({ ...jsonFile, name: "fictional.json" });
		await page.getByRole("heading", { name: "Import a resume" }).waitFor();
		await settle(page);
		const language = page.getByLabel(/Resume language/).first();
		await language.click();
		await page
			.getByRole("option", { name: /Spanish|Español/ })
			.first()
			.click();
		await settle(page);
		const heading = page.getByRole("heading", { name: "Import a resume" });
		const hb = await heading.boundingBox();
		await capture(
			scenes["dropped-import-language"],
			page,
			{ x: Math.max(0, Math.round(hb.x - 64)), y: Math.max(0, Math.round(hb.y - 24)), width: 860, height: 368 },
			true,
		);
		await page.getByRole("button", { name: "Cancel", exact: true }).click();
		await page.goto("/dashboard/documents/import");
		await page.locator('input[type="file"]').first().setInputFiles(jsonFile);
		await page.getByRole("heading", { name: "Imported" }).waitFor({ timeout: 30000 });
		await settle(page);
		const card = page.locator('[data-design="import-card"]');
		const cb = await card.boundingBox();
		await capture(
			scenes["import-finished"],
			page,
			{ x: Math.round(cb.x), y: Math.round(cb.y), width: Math.round(cb.width), height: Math.round(cb.height) },
			true,
		);
		await page.setViewportSize({ width: 1440, height: 1000 });
		await page.getByRole("button", { name: "Open in editor" }).click();
		await page.waitForTimeout(9000);
		await settle(page);
		await capture(scenes["imported-from-note"], page);
		// History panel via Download menu.
		await page.getByRole("button", { name: "Version history", exact: true }).click();
		await page.waitForTimeout(2500);
		await settle(page);
		await capture(scenes["ai-import-history"], page, { x: 0, y: 0, width: 440, height: 1000 });
		await context.close();
	}

	// Word without AI and PDF local review.
	{
		const { context, page } = await makePage(1024, 900);
		await signup(page, "wordpdf");
		await page.goto("/dashboard/documents/import");
		await page.getByRole("button", { name: "Choose a file", exact: true }).waitFor();
		const { zipSync, strToU8 } = await import("fflate").catch(() => ({}));
		let docx;
		if (zipSync)
			docx = Buffer.from(
				zipSync({
					"word/document.xml": strToU8(
						'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Fictional Resume</w:t></w:r></w:p></w:body></w:document>',
					),
				}),
			);
		else docx = Buffer.from("PK fictional docx");
		await page.locator('input[type="file"]').first().setInputFiles({
			name: "Fictional-Resume.docx",
			mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
			buffer: docx,
		});
		await page.getByText("Ways in without AI").waitFor({ timeout: 30000 });
		await settle(page);
		const heading = page.getByRole("heading", { name: "Import a resume" });
		const hb = await heading.boundingBox();
		await capture(
			scenes["import-word-needs-ai"],
			page,
			{ x: Math.max(0, Math.round(hb.x - 64)), y: Math.max(0, Math.round(hb.y - 24)), width: 860, height: 315 },
			true,
		);
		await page.goto("/dashboard/documents/import");
		await page.getByRole("button", { name: "Choose a file", exact: true }).waitFor();
		await page
			.locator('input[type="file"]')
			.first()
			.setInputFiles({
				name: "Avery-Morgan.pdf",
				mimeType: "application/pdf",
				buffer: readFileSync(resolve(root, "apps/web/public/templates/pdf/azurill.pdf")),
			});
		await page.waitForTimeout(9000);
		const readLocal = page.getByRole("button", { name: /Read on this device/ });
		if (await readLocal.count()) await readLocal.click();
		await page.getByText("What was found").waitFor({ timeout: 60000 });
		await settle(page);
		const hb2 = await page.getByRole("heading", { name: "Import a resume" }).boundingBox();
		await capture(
			scenes["pdf-review"],
			page,
			{ x: Math.max(0, Math.round(hb2.x - 64)), y: Math.round(hb2.y + 150), width: 860, height: 325 },
			true,
		);
		await context.close();
	}

	// AI connection lookup loading and error on import page.
	for (const mode of ["loading", "error"]) {
		const { context, page } = await makePage(1024, 900);
		await signup(page, mode);
		await page.route(/navigationCounts\/__batch__/, async (route) => {
			if (mode === "loading") await new Promise((r) => setTimeout(r, 12000));
			else
				await route.fulfill({
					status: 500,
					contentType: "application/json",
					body: JSON.stringify({ error: "Fictional lookup failure" }),
				});
		});
		await page.setViewportSize({ width: 1440, height: 1000 });
		await page.goto("/dashboard/documents/import");
		await page.getByRole("heading", { name: "Import a resume" }).waitFor({ timeout: 30000 });
		await page.waitForTimeout(mode === "loading" ? 1000 : 15000);
		await settle(page);
		const heading = page.getByRole("heading", { name: "Import a resume" });
		const hb = await heading.boundingBox();
		await capture(
			scenes[mode === "loading" ? "new-loading" : "new-lookup-error"],
			page,
			{ x: Math.max(0, Math.round(hb.x - 64)), y: Math.max(0, Math.round(hb.y - 24)), width: 700, height: 608 },
			true,
		);
		await context.close();
	}
} finally {
	await browser.close();
}
