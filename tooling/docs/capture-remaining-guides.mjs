#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

// Recreate remaining English guide screenshots from an isolated local Agent4Jobs instance.
// Writes *.agent4jobs-candidate.* beside originals; review, then promote deliberately.
const root = resolve(import.meta.dirname, "../..");
const baseArg = process.argv.indexOf("--base-url");
const baseURL = (baseArg >= 0 ? process.argv[baseArg + 1] : process.env.DOCS_CAPTURE_BASE_URL)?.replace(/\/$/, "");
if (!baseURL) throw new Error("Pass --base-url http://localhost:<port>");
const suffix = process.env.DOCS_CAPTURE_SUFFIX ?? Date.now().toString(36);

const scenes = Object.fromEntries(
	[
		["passkeys-list", "docs/images/guides/setting-up-passkeys/passkeys-list", 1440, 1000, "webp"],
		["name-this-passkey", "docs/images/guides/setting-up-passkeys/name-this-passkey", 440, 214, "webp"],
		["contrast-warning", "docs/images/guides/choosing-colors/contrast-warning", 399, 318, "webp"],
		[
			"applications-board-view",
			"docs/images/guides/tracking-job-applications/applications-board-view",
			1440,
			1000,
			"webp",
		],
		[
			"share-sheet-download-tab",
			"docs/images/guides/exporting-your-resume/share-sheet-download-tab",
			440,
			1000,
			"webp",
		],
		["password-dark", "docs/images/guides/sharing-your-resume-publicly/password-dark", 390, 900, "png"],
	].map(([name, path, width, height, format]) => [
		name,
		{ name, output: `${path}.agent4jobs-candidate.${format}`, width, height, format },
	]),
);

const browser = await chromium.launch();
const work = mkdtempSync(resolve(tmpdir(), "agent4jobs-remaining-"));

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
async function capture(scene, page, clip, scale = false) {
	await audit(page, scene.name, clip);
	const png = resolve(work, `${scene.name}.png`);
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
async function api(page, method, path, data) {
	const response = await page.request.fetch(path, { method, data });
	if (!response.ok()) throw new Error(`${method} ${path} failed (${response.status()}): ${await response.text()}`);
	return response.json().catch(() => null);
}

try {
	// Passkeys: fictional passkey row served to the real settings UI.
	{
		const { context, page } = await makePage();
		await signup(page, "passkeys");
		await page.route(/\/api\/auth\/passkey\//, async (route) => {
			console.log("passkey route", route.request().method(), route.request().url());
			if (route.request().url().includes("list")) {
				await route.fulfill({
					status: 200,
					contentType: "application/json",
					body: JSON.stringify([
						{
							id: "docs-test-passkey",
							name: "MacBook Pro",
							createdAt: "2026-12-01T12:00:00.000Z",
							deviceType: "multiDevice",
							backedUp: true,
							transports: "internal",
						},
					]),
				});
			} else await route.continue();
		});
		await page.goto("/dashboard/settings/account#passkeys");
		await page.getByText("MacBook Pro", { exact: true }).waitFor({ timeout: 30000 });
		await settle(page);
		await capture(scenes["passkeys-list"], page);
		await page.getByText("Rename", { exact: true }).first().click();
		await page.getByText("Name this passkey").waitFor();
		const input = page.locator("input:visible").last();
		await input.fill("Docs test passkey");
		await settle(page);
		const box = await page.evaluate(() => {
			const heading = [...document.querySelectorAll("*")].find(
				(e) =>
					e.childNodes.length &&
					[...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() === "Name this passkey"),
			);
			let el = heading;
			while (el && !el.querySelector("input")) el = el.parentElement;
			const r = el.getBoundingClientRect();
			return { x: r.x, y: r.y, width: r.width, height: r.height };
		});
		await capture(
			scenes["name-this-passkey"],
			page,
			{ x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) },
			true,
		);
		await context.close();
	}

	// Editor scenes: contrast warning and download sheet, plus public password page.
	{
		const { context, page } = await makePage();
		const username = await signup(page, "editor");
		const resumeId = await api(page, "POST", "/api/openapi/resumes", {
			name: "Product designer",
			tags: [],
			withSampleData: true,
		});
		const saved = await api(page, "GET", `/api/openapi/resumes/${resumeId}`);
		await api(page, "PUT", `/api/openapi/resumes/${resumeId}`, {
			name: "Product designer",
			slug: "product-designer",
			isPublic: true,
			data: saved.data,
		});
		await api(page, "POST", "/api/rpc/resume/setPassword", { json: { id: resumeId, password: "docs-password" } });
		await page.goto(`/builder/${resumeId}`);
		await page.getByRole("tab", { name: "Design", exact: true }).waitFor({ timeout: 30000 });
		await page.getByRole("tab", { name: "Design", exact: true }).click();
		await page.waitForTimeout(2500);
		const colorToggle = page.getByText("Color", { exact: true }).first();
		if (await colorToggle.count()) await colorToggle.click();
		const colorInput = page.locator('input:visible[value^="#"]').first();
		await colorInput.waitFor({ timeout: 30000 });
		await colorInput.fill("#0084D1");
		await colorInput.press("Enter");
		await page.getByText(/Too light for headings/).waitFor({ timeout: 30000 });
		await settle(page);
		const warning = page.getByText(/Too light for headings/);
		const wb = await warning.boundingBox();
		await capture(
			scenes["contrast-warning"],
			page,
			{ x: Math.max(0, Math.round(wb.x - 24)), y: Math.max(0, Math.round(wb.y - 190)), width: 399, height: 318 },
			false,
		);
		// Download sheet: 440px from the right on desktop.
		await page.getByRole("button", { name: "More download formats", exact: true }).first().click();
		await page.getByText("Best for applying").waitFor({ timeout: 30000 });
		await settle(page);
		const sheetBox = await page.evaluate(() => {
			const el = [...document.querySelectorAll("*")].find((e) => e.textContent?.trim() === "Best for applying");
			let node = el;
			while (node && node.getBoundingClientRect().width < 400) node = node.parentElement;
			const r = node.getBoundingClientRect();
			return { x: Math.round(r.x), y: 0, width: Math.round(r.width), height: 1000 };
		});
		await capture(scenes["share-sheet-download-tab"], page, sheetBox, true);
		await context.close();

		// Public password page, dark, wrong password message.
		const pub = await makePage(390, 900, "dark");
		await pub.page.goto(`/${username}/product-designer`);
		await pub.page.getByText(/password-protected/).waitFor({ timeout: 30000 });
		await pub.page.locator('input[type="password"]').fill("wrong-password");
		await pub.page.getByRole("button", { name: "Unlock", exact: true }).click();
		await pub.page.getByText(/isn't correct/).waitFor({ timeout: 30000 });
		await settle(pub.page);
		await capture(scenes["password-dark"], pub.page);
		await pub.context.close();
	}

	// Applications board with fictional jobs across stages.
	{
		const { context, page } = await makePage();
		await signup(page, "board");
		const jobs = [
			["Quarry Park Studio", "Gameplay Engineer", "saved"],
			["Maple & Moss", "Gameplay Engineer", "saved"],
			["Starlight Works", "Gameplay Engineer", "applied"],
			["Lumen Games", "Gameplay Engineer", "applied"],
			["Copperleaf Games", "Gameplay Engineer", "screening"],
			["Northwind Games", "Senior Gameplay Programmer", "interview"],
		];
		for (const [company, role, status] of jobs)
			await api(page, "POST", "/api/openapi/applications", { company, role, status });
		await page.goto("/dashboard/applications");
		await page.getByRole("heading", { name: "Applications", exact: true }).waitFor({ timeout: 30000 });
		await page.getByText("Board", { exact: true }).first().click();
		await page.getByText("Quarry Park Studio").waitFor({ timeout: 30000 });
		await settle(page);
		await capture(scenes["applications-board-view"], page);
		await context.close();
	}
} finally {
	await browser.close();
}
