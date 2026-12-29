#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

// Recreate section A English guide screenshots from an isolated local Agent4Jobs instance.
// Writes *.agent4jobs-candidate.* beside originals; review, then promote deliberately.
const root = resolve(import.meta.dirname, "../..");
const baseArg = process.argv.indexOf("--base-url");
const baseURL = (baseArg >= 0 ? process.argv[baseArg + 1] : process.env.DOCS_CAPTURE_BASE_URL)?.replace(/\/$/, "");
if (!baseURL) throw new Error("Pass --base-url http://localhost:<port>");
const suffix = process.env.DOCS_CAPTURE_SUFFIX ?? Date.now().toString(36);

const scenes = Object.fromEntries(
	[
		[
			"applications-list-view",
			"docs/images/guides/tracking-job-applications/applications-list-view",
			1440,
			1000,
			"webp",
		],
		["tags-dialog", "docs/images/guides/organizing-with-tags/tags-dialog", 480, 312, "webp"],
		["new-document-dialog", "docs/images/guides/creating-your-first-resume/new-document-dialog", 640, 362, "webp"],
		[
			"remove-domain-confirmation",
			"docs/images/guides/sharing-your-resume-publicly/remove-domain-confirmation",
			1280,
			720,
			"png",
		],
	].map(([name, path, width, height, format]) => [
		name,
		{ name, output: `${path}.agent4jobs-candidate.${format}`, width, height, format },
	]),
);

const browser = await chromium.launch();
const work = mkdtempSync(resolve(tmpdir(), "agent4jobs-section-a-"));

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
// Crop centred on a dialog at the scene's aspect, scaled to the scene size.
async function captureDialog(scene, page, dialog) {
	const box = await dialog.boundingBox();
	if (!box) throw new Error(`${scene.name}: dialog has no box`);
	console.log(`${scene.name}: dialog box ${JSON.stringify(box)}`);
	const viewport = page.viewportSize();
	const aspect = scene.width / scene.height;
	let width = Math.min(viewport.width, Math.max(box.width, box.height * aspect));
	let height = width / aspect;
	if (height > viewport.height) {
		height = viewport.height;
		width = height * aspect;
	}
	const clip = {
		x: Math.round(Math.min(Math.max(0, box.x + box.width / 2 - width / 2), viewport.width - width)),
		y: Math.round(Math.min(Math.max(0, box.y + box.height / 2 - height / 2), viewport.height - height)),
		width: Math.round(width),
		height: Math.round(height),
	};
	await capture(scene, page, clip, clip.width !== scene.width || clip.height !== scene.height);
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
	const text = await response.text();
	return text ? JSON.parse(text) : null;
}
// Sample data renamed to the fictional account holder, sample links dropped.
function fictionalize(data) {
	if (data?.basics) {
		data.basics.name = "Alex Morgan";
		data.basics.headline = "Product Designer";
		data.basics.email = "alex.morgan@example.test";
		data.basics.phone = "";
		data.basics.customFields = [];
		if (data.basics.website) data.basics.website = { url: "", label: "" };
		if (data.basics.location) data.basics.location = "Remote";
	}
	return data;
}
const daysAgo = (days) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

try {
	const { context, page } = await makePage();
	await signup(page, "sectiona");

	// Fictional library: three resumes, one tagged games/unity, one published as primary.
	const taggedId = await api(page, "POST", "/api/openapi/resumes", {
		name: "Gameplay Engineer",
		tags: ["games", "unity"],
		withSampleData: true,
	});
	const resumeId = await api(page, "POST", "/api/openapi/resumes", {
		name: "Product designer",
		tags: [],
		withSampleData: true,
	});
	await api(page, "POST", "/api/openapi/resumes", { name: "Design lead", tags: [], withSampleData: true });
	const saved = await api(page, "GET", `/api/openapi/resumes/${resumeId}`);
	fictionalize(saved.data);
	await api(page, "PUT", `/api/openapi/resumes/${resumeId}`, {
		name: "Product designer",
		slug: "product-designer",
		isPublic: true,
		isPrimary: true,
		data: saved.data,
	});

	// Applications across stages, mirroring the original list view.
	const jobs = [
		["Northwind Games", "Senior Gameplay Programmer", "interview", undefined],
		["Harborlight Labs", "Gameplay Engineer", "offer", undefined],
		["Copperleaf Games", "Gameplay Engineer", "screening", undefined],
		["Starlight Works", "Gameplay Engineer", "applied", daysAgo(15)],
		["Lumen Games", "Gameplay Engineer", "applied", daysAgo(18)],
		["Quarry Park Studio", "Gameplay Engineer", "saved", undefined],
		["Maple & Moss", "Gameplay Engineer", "saved", undefined],
	];
	for (const [company, role, status, stageEnteredAt] of jobs)
		await api(page, "POST", "/api/openapi/applications", {
			company,
			role,
			status,
			location: "Remote",
			resumeId: taggedId,
			...(stageEnteredAt ? { stageEnteredAt } : {}),
		});
	await page.goto("/dashboard/applications");
	await page.getByRole("heading", { name: "Applications", exact: true }).waitFor({ timeout: 30000 });
	await page.getByText("Northwind Games").first().waitFor({ timeout: 30000 });
	const listTab = page.getByText("List", { exact: true }).first();
	if (await listTab.count()) await listTab.click();
	await settle(page);
	await capture(scenes["applications-list-view"], page);

	// Tags dialog from the tagged resume's card menu.
	await page.goto("/dashboard/documents");
	await page.getByText("Gameplay Engineer").first().waitFor({ timeout: 30000 });
	await settle(page);
	const card = page.locator("article, [data-slot='card']").filter({ hasText: "Gameplay Engineer" }).first();
	await card.getByRole("button").last().click();
	await page.getByRole("menuitem", { name: /Tags/ }).click();
	const tagsDialog = page.getByRole("dialog", { name: "Tags" });
	await tagsDialog.waitFor({ timeout: 30000 });
	await settle(page);
	await captureDialog(scenes["tags-dialog"], page, tagsDialog);
	await page.keyboard.press("Escape");
	await page.waitForTimeout(400);

	await context.close();

	// New document dialog. An empty library offers import/blank/sample instead,
	// so seed one resume for the New button to exist.
	{
		const fresh = await makePage();
		await signup(fresh.page, "first");
		await api(fresh.page, "POST", "/api/openapi/resumes", {
			name: "Product designer",
			tags: [],
			withSampleData: true,
		});
		await fresh.page.goto("/dashboard/documents");
		await fresh.page.getByRole("button", { name: /^New/ }).first().waitFor({ timeout: 30000 });
		await fresh.page.getByRole("button", { name: /^New/ }).first().click();
		const newDialog = fresh.page.getByRole("dialog").last();
		await newDialog.waitFor({ timeout: 30000 });
		await settle(fresh.page);
		console.log(`new-document-dialog text: ${(await newDialog.innerText()).replace(/\s+/g, " ").slice(0, 400)}`);
		await captureDialog(scenes["new-document-dialog"], fresh.page, newDialog);
		await fresh.context.close();
	}

	// Remove-domain confirmation in the builder Share panel at 1280x720.
	// The fictional domain is set through the real API; it stays unverified
	// (DNS proof is impossible from localhost), so the panel behind the
	// confirmation reads "Not connected yet" rather than "Connected".
	const share = await makePage(1280, 720);
	await signup(share.page, "domain");
	const domainResumeId = await api(share.page, "POST", "/api/openapi/resumes", {
		name: "Product designer",
		tags: [],
		withSampleData: true,
	});
	const domainSaved = await api(share.page, "GET", `/api/openapi/resumes/${domainResumeId}`);
	fictionalize(domainSaved.data);
	await api(share.page, "PUT", `/api/openapi/resumes/${domainResumeId}`, {
		name: "Product designer",
		slug: "product-designer",
		isPublic: true,
		isPrimary: true,
		data: domainSaved.data,
	});
	await api(share.page, "PUT", "/api/openapi/custom-domain", { hostname: "resume.alexmorgan.example" });
	await share.page.goto(`/builder/${domainResumeId}`);
	await share.page.getByRole("tab", { name: /Share/ }).first().waitFor({ timeout: 30000 });
	await share.page.getByRole("tab", { name: /Share/ }).first().click();
	await share.page.getByText("Short link and domain").first().waitFor({ timeout: 30000 });
	await share.page.getByText("Short link and domain").first().click();
	await share.page.getByText("resume.alexmorgan.example").first().waitFor({ timeout: 30000 });
	await settle(share.page);
	await share.page.getByRole("button", { name: "Remove", exact: true }).click();
	await share.page.getByText("Remove the custom domain?").waitFor({ timeout: 30000 });
	await settle(share.page);
	await capture(scenes["remove-domain-confirmation"], share.page);
	await share.context.close();
} finally {
	await browser.close();
}
