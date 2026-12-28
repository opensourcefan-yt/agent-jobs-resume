#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

// Recreate English tags/trash documentation screenshots from an isolated local Agent4Jobs instance.
// Writes *.agent4jobs-candidate.* beside originals; review, then promote deliberately.
const root = resolve(import.meta.dirname, "../..");
const baseArg = process.argv.indexOf("--base-url");
const baseURL = (baseArg >= 0 ? process.argv[baseArg + 1] : process.env.DOCS_CAPTURE_BASE_URL)?.replace(/\/$/, "");
if (!baseURL) throw new Error("Pass --base-url http://localhost:<port>");
const suffix = process.env.DOCS_CAPTURE_SUFFIX ?? Date.now().toString(36);

const scenes = Object.fromEntries(
	[
		["builder-tags", "docs/images/guides/career/builder-tags", 480, 336, "png"],
		["document-tags", "docs/images/guides/organizing-with-tags/document-tags", 1200, 580, "webp"],
		["tag-filter-active", "docs/images/guides/organizing-with-tags/tag-filter-active", 1440, 1000, "webp"],
		["moved-to-trash-toast", "docs/images/guides/using-the-trash/moved-to-trash-toast", 1440, 1000, "webp"],
		["trash-in-sidebar", "docs/images/guides/using-the-trash/trash-in-sidebar", 240, 1000, "webp"],
		["trash-pagination", "docs/images/guides/using-the-trash/trash-pagination", 1040, 720, "png"],
		["trash-page-selection", "docs/images/guides/using-the-trash/trash-page-selection", 1600, 820, "webp"],
		["trash-page-row-menu", "docs/images/guides/using-the-trash/trash-page-row-menu", 1600, 489, "webp"],
		["application-trash", "docs/images/guides/using-the-trash/application-trash", 1040, 720, "png"],
		["delete-now-confirmation", "docs/images/guides/using-the-trash/delete-now-confirmation", 880, 364, "webp"],
		["empty-trash-confirmation", "docs/images/guides/using-the-trash/empty-trash-confirmation", 880, 364, "webp"],
	].map(([name, path, width, height, format]) => [
		name,
		{ name, output: `${path}.agent4jobs-candidate.${format}`, width, height, format },
	]),
);

const browser = await chromium.launch();
const work = mkdtempSync(resolve(tmpdir(), "agent4jobs-tags-trash-"));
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

async function audit(page, scene) {
	const findings = await page.evaluate(() => {
		const visible = (e) => {
			const s = getComputedStyle(e);
			const r = e.getBoundingClientRect();
			return s.display !== "none" && s.visibility !== "hidden" && r.width > 0 && r.height > 0;
		};
		const values = [document.title];
		for (const e of document.querySelectorAll("body *")) {
			if (!visible(e)) continue;
			if (!e.children.length && e.textContent?.trim()) values.push(e.textContent.trim());
			for (const a of ["aria-label", "title", "alt", "placeholder", "href", "src", "value"]) {
				const v = e.getAttribute(a);
				if (v) values.push(v);
			}
		}
		const patterns = [/Reactive Resume/i, /reactive-resume/i, /rxresu/i, /\bRx\b/];
		return [...new Set(values.filter((v) => patterns.some((p) => p.test(v))))];
	});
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
	await audit(page, scene.name);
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
	await context.addInitScript(() => Object.defineProperty(navigator, "platform", { get: () => "MacIntel" }));
	const page = await context.newPage();
	await page.route(/https:\/\/fonts\.gstatic\.(com|cn)\/.*/, (route) => {
		const file = localFonts.get(new URL(route.request().url()).pathname);
		return file
			? route.fulfill({ path: file, contentType: "font/ttf", headers: { "access-control-allow-origin": "*" } })
			: route.abort();
	});
	return { context, page };
}
async function api(page, method, path, data) {
	const response = await page.request.fetch(path, { method, data });
	if (!response.ok()) throw new Error(`${method} ${path} failed (${response.status()}): ${await response.text()}`);
	const text = await response.text();
	return text ? JSON.parse(text) : null;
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
const createResume = (page, name, tags = []) =>
	api(page, "POST", "/api/openapi/resumes", { name, tags, withSampleData: true });
const createLetter = (page, name, company, tags = []) =>
	api(page, "POST", "/api/openapi/cover-letters", { name, recipientCompany: company, tags, withSampleData: true }).then(
		(r) => r.id ?? r,
	);
const trashDocument = (page, type, id) => api(page, "PUT", `/api/openapi/documents/${type}/${id}/trash`, {});

try {
	// Tags: fictional library, editor dialog, Documents dialog and active filter.
	{
		const { context, page } = await makePage();
		await signup(page, "tags");
		const docs = [
			["Product designer — Kin Studio", ["unity", "product"]],
			["Product designer — Portfolio", ["portfolio", "product"]],
			["Kin Studio — Senior product designer", ["unity", "senior"]],
			["Design lead", ["leadership"]],
		];
		const ids = [];
		for (const [name, tags] of docs) ids.push(await createResume(page, name, tags));
		await createLetter(page, "Cover Letter — Kin Studio", "Kin Studio", ["unity"]);
		await createLetter(page, "Cover Letter — Northwind", "Northwind", ["product"]);
		await page.goto("/dashboard/documents");
		await page.getByRole("heading", { name: "Documents", exact: true }).waitFor();
		await page.getByText("Agent4Jobs Resume", { exact: true }).waitFor();
		await settle(page);
		// Active #unity filter.
		await page
			.getByRole("button", { name: /#unity/ })
			.first()
			.click();
		await page.waitForTimeout(3000);
		await settle(page);
		await capture(scenes["tag-filter-active"], page);
		await page
			.getByRole("button", { name: /#unity/ })
			.first()
			.click();
		// Documents tags dialog at its original 1200x580 frame.
		await page.setViewportSize({ width: 1200, height: 580 });
		await page.goto("/dashboard/documents");
		await page.getByText("Product designer — Kin Studio").first().waitFor();
		const card = page
			.locator("article, [data-slot='card']")
			.filter({ hasText: "Product designer — Kin Studio" })
			.first();
		await card
			.getByRole("button")
			.last()
			.click()
			.catch(async () => {
				await page
					.getByRole("button", { name: /Options|More/ })
					.first()
					.click();
			});
		await page.getByRole("menuitem", { name: /Tags/ }).click();
		await page.getByRole("dialog", { name: "Tags" }).waitFor();
		await settle(page);
		await capture(scenes["document-tags"], page);
		await page.keyboard.press("Escape");
		// Editor tags dialog, base + portfolio, cropped to dialog.
		await page.setViewportSize({ width: 1440, height: 1000 });
		const builderId = await createResume(page, "Product designer", ["base", "portfolio"]);
		await page.goto(`/builder/${builderId}`);
		await page.getByRole("tab", { name: "Write", exact: true }).waitFor();
		await page
			.getByRole("button", { name: /Product designer/ })
			.first()
			.click();
		await page.getByRole("menuitem", { name: /Tags/ }).click();
		const dialog = page.getByRole("dialog", { name: "Tags" });
		await dialog.waitFor();
		await settle(page);
		const box = await dialog.boundingBox();
		await capture(scenes["builder-tags"], page, {
			x: Math.round(box.x + box.width / 2 - 240),
			y: Math.round(box.y),
			width: 480,
			height: 336,
		});
		await context.close();
	}

	// Trash: toast, sidebar, selection, row menu, confirmations and application.
	{
		const { context, page } = await makePage();
		await signup(page, "trash");
		for (const name of ["First Resume", "Game Developer Resume", "Frontend Engineer", "David Kowalski"])
			await createResume(page, name, []);
		await createLetter(page, "Cover Letter — Northwind", "Northwind", []);
		await createLetter(page, "Cover Letter — Harbour", "Harbour", []);
		await page.goto("/dashboard/documents");
		await page.getByText("Frontend Engineer").first().waitFor();
		const card = page.locator("article, [data-slot='card']").filter({ hasText: "Frontend Engineer" }).first();
		await card.getByRole("button").last().click();
		await page.getByRole("menuitem", { name: /Move to Trash/ }).click();
		await page.getByText(/moved to Trash/).waitFor();
		await settle(page);
		await capture(scenes["moved-to-trash-toast"], page);
		await capture(scenes["trash-in-sidebar"], page, { x: 0, y: 0, width: 240, height: 1000 });
		await context.close();
	}
	{
		const { context, page } = await makePage(1600, 820);
		await signup(page, "trashpage");
		const old = await createResume(page, "Old draft", []);
		const bright = await createResume(page, "Brightwell — Product designer", []);
		const copy = await createResume(page, "Product designer (copy)", []);
		for (const id of [old, bright, copy]) await trashDocument(page, "resume", id);
		const created = await api(page, "POST", "/api/openapi/applications", {
			company: "Brightwell",
			role: "Product designer",
		});
		const appId = created?.id ?? created;
		await api(page, "POST", "/api/rpc/applications/trash", { json: { id: appId } });
		await page.goto("/dashboard/trash");
		await page.getByRole("heading", { name: "Trash", exact: true }).waitFor();
		await page.getByText("Old draft").first().waitFor();
		await settle(page);
		// Row menu first (1600x489 crop).
		await page.getByRole("button", { name: "More for Old draft", exact: true }).click({ force: true });
		await page.getByRole("menuitem", { name: "Restore", exact: true }).waitFor();
		await settle(page);
		await capture(scenes["trash-page-row-menu"], page, { x: 0, y: 0, width: 1600, height: 489 });
		// Delete confirmation from row menu.
		await page.getByRole("menuitem", { name: /Delete permanently/ }).click();
		const deleteDialog = page.getByRole("alertdialog").or(page.getByRole("dialog")).last();
		await deleteDialog.waitFor();
		await settle(page);
		let box = await deleteDialog.boundingBox();
		await capture(
			scenes["delete-now-confirmation"],
			page,
			{
				x: Math.round(box.x),
				y: Math.round(box.y),
				width: Math.round(box.width),
				height: Math.round(box.height),
			},
			true,
		);
		await page.getByRole("button", { name: "Keep in Trash", exact: true }).click();
		// Selection bar.
		await page.getByLabel("Select Old draft", { exact: true }).click({ force: true });
		await settle(page);
		await capture(scenes["trash-page-selection"], page);
		await page.keyboard.press("Escape");
		// Empty trash confirmation.
		await page
			.getByRole("button", { name: /Empty Trash/ })
			.first()
			.click();
		const emptyDialog = page.getByRole("alertdialog").or(page.getByRole("dialog")).last();
		await emptyDialog.waitFor();
		await settle(page);
		box = await emptyDialog.boundingBox();
		await capture(
			scenes["empty-trash-confirmation"],
			page,
			{
				x: Math.round(box.x),
				y: Math.round(box.y),
				width: Math.round(box.width),
				height: Math.round(box.height),
			},
			true,
		);
		await page.getByRole("button", { name: "Keep in Trash", exact: true }).click();
		// Application filter at 1040x720.
		await page.setViewportSize({ width: 1040, height: 720 });
		await page.goto("/dashboard/trash?kind=applications");
		await page.getByRole("heading", { name: "Trash", exact: true }).waitFor();
		await settle(page);
		await capture(scenes["application-trash"], page);
		await context.close();
	}
	// Pagination: 205 trashed letters, restore one on last page -> 201-204 of 204 + toast.
	{
		const { context, page } = await makePage(1040, 720);
		await signup(page, "trashpages");
		for (let i = 1; i <= 205; i++) {
			const name = `Archived ${i % 2 ? "Nine" : "Eight"} ${String(i).padStart(5, "0")}`;
			const id = await createLetter(page, name, "Fictional", []);
			await trashDocument(page, "letter", id);
		}
		await page.goto("/dashboard/trash");
		await page.getByRole("heading", { name: "Trash", exact: true }).waitFor();
		await settle(page);
		for (let i = 0; i < 2; i++) {
			await page.getByRole("button", { name: "Next", exact: true }).click();
			await settle(page);
		}
		const restore = page.getByRole("button", { name: "Restore", exact: true }).first();
		await restore.click();
		await page
			.getByText(/1 document restored|restored/)
			.first()
			.waitFor()
			.catch(() => {});
		await settle(page);
		await capture(scenes["trash-pagination"], page);
		await context.close();
	}
} finally {
	await browser.close();
}
