#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

// Recreate section B English guide screenshots (editor scenes) from an isolated local
// Agent4Jobs instance with fictional sample data. Writes *.agent4jobs-candidate.* beside
// the originals; review, then promote deliberately. No commit or upload is done here.
const root = resolve(import.meta.dirname, "../..");
const baseArg = process.argv.indexOf("--base-url");
const baseURL = (baseArg >= 0 ? process.argv[baseArg + 1] : process.env.DOCS_CAPTURE_BASE_URL)?.replace(/\/$/, "");
if (!baseURL) throw new Error("Pass --base-url http://localhost:<port>");
const suffix = process.env.DOCS_CAPTURE_SUFFIX ?? Date.now().toString(36);

const scenes = Object.fromEntries(
	[
		["empty-pikachu-header", "docs/images/guides/choosing-a-template/empty-pikachu-header", 489, 72],
		["overflow-chip", "docs/images/guides/fitting-content-on-a-page/overflow-chip", 880, 32],
		["page-boundary-marker", "docs/images/guides/fitting-content-on-a-page/page-boundary-marker", 1440, 1000],
		["find-an-entry-by-name", "docs/images/guides/applying-custom-styles/find-an-entry-by-name", 1440, 1000],
		["layout-move-to-menu", "docs/images/guides/arranging-the-layout/layout-move-to-menu", 298, 145],
	].map(([name, path, width, height]) => [name, { name, output: `${path}.agent4jobs-candidate.webp`, width, height }]),
);

const browser = await chromium.launch();
const work = mkdtempSync(resolve(tmpdir(), "agent4jobs-section-b-"));
const context = await browser.newContext({
	baseURL,
	viewport: { width: 1440, height: 1000 },
	deviceScaleFactor: 1,
	locale: "en-GB",
	timezoneId: "Europe/London",
	colorScheme: "light",
	reducedMotion: "reduce",
});
const page = await context.newPage();

// The sample resume uses IBM Plex Serif + Fira Sans Condensed, whose files ship in
// apps/web/public/fonts. Serve those bytes for the catalog font requests so captures
// work without reaching Google Fonts; the rendered type is the same.
const fontBytes = {
	serif400: readFileSync(resolve(root, "apps/web/public/fonts/ibm-plex-serif-400.ttf")),
	serif600: readFileSync(resolve(root, "apps/web/public/fonts/ibm-plex-serif-600.ttf")),
	fira500: readFileSync(resolve(root, "apps/web/public/fonts/fira-sans-condensed-500.ttf")),
};
await page.route(/fonts\.gstatic\.(com|cn)/, async (route) => {
	const url = route.request().url();
	const body = url.includes("firasanscondensed")
		? fontBytes.fira500
		: url.includes("jizAREVNn1dOx-zrZ2X3pZvkTi2k")
			? fontBytes.serif600
			: fontBytes.serif400;
	await route.fulfill({ status: 200, contentType: "font/ttf", body });
});

async function audit(scene, clip) {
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

async function settle() {
	await page.evaluate(async () => {
		await document.fonts.ready;
		await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
	});
	await page.waitForTimeout(700);
}

async function capture(scene, clip, scale = false) {
	await audit(scene.name, clip);
	const png = resolve(work, `${scene.name}.png`);
	await page.screenshot({ path: png, animations: "disabled", ...(clip ? { clip } : {}) });
	execFileSync(
		"ffmpeg",
		[
			"-y",
			"-loglevel",
			"error",
			"-i",
			png,
			...(scale ? ["-vf", `scale=${scene.width}:${scene.height}:flags=lanczos`] : []),
			"-c:v",
			"libwebp",
			"-quality",
			"82",
			"-frames:v",
			"1",
			resolve(root, scene.output),
		],
		{ stdio: "inherit" },
	);
	console.log(`${scene.name}: ${scene.output} (${scene.width}x${scene.height})`);
}

async function api(method, path, data) {
	const response = await page.request.fetch(path, { method, data });
	if (!response.ok()) throw new Error(`${method} ${path} failed (${response.status()}): ${await response.text()}`);
	return response.json().catch(() => null);
}

async function signup() {
	const username = `alex-b-${suffix}`.slice(0, 30);
	const response = await page.request.post("/api/auth/sign-up/email", {
		headers: { origin: baseURL, referer: `${baseURL}/auth/register` },
		data: {
			name: "Alex Morgan",
			email: `alex.b.${suffix}@example.test`,
			password: "DocsCapture123!",
			username,
			displayUsername: username,
			callbackURL: "/dashboard",
		},
	});
	if (!response.ok()) throw new Error(`Sign-up failed (${response.status()}): ${await response.text()}`);
}

// Fictional sample resume, with contact details on example.test like the other
// capture scripts, then the caller's mutation for the scene.
async function makeResume(name, mutate) {
	const id = await api("POST", "/api/openapi/resumes", { name, tags: [], withSampleData: true });
	const saved = await api("GET", `/api/openapi/resumes/${id}`);
	const data = saved.data;
	data.basics.email = "david.kowalski@example.test";
	data.basics.website = { url: "https://portfolio.example.test", label: "portfolio.example.test" };
	data.basics.customFields = [];
	if (mutate) mutate(data);
	await api("PUT", `/api/openapi/resumes/${id}`, { name, slug: saved.slug, isPublic: false, data });
	return id;
}

async function openEditor(id) {
	// The editor occasionally lands on an error screen on first load; reload and retry.
	for (let attempt = 1; attempt <= 10; attempt++) {
		await page.goto(`/builder/${id}`);
		const opened = await page
			.waitForFunction(
				() => document.body.innerText.includes("Sections") || document.body.innerText.includes("Something went wrong"),
				null,
				{ timeout: 45000 },
			)
			.then(() => page.evaluate(() => document.body.innerText.includes("Sections")))
			.catch(() => false);
		if (opened) break;
		if (attempt === 10) throw new Error("Editor did not open after 10 attempts");
		console.log(`editor open retry ${attempt}`);
	}
	await page.waitForFunction(
		() =>
			document.querySelectorAll("canvas").length > 0 &&
			!document.body.innerText.includes("Loading page") &&
			!document.body.innerText.includes("Fonts could not"),
		null,
		{ timeout: 90000 },
	);
	await page.waitForTimeout(2000);
	await settle();
}

try {
	await signup();

	// Overflow: extra fictional entries push authored page 1 (and page 2) past their
	// planned pages, so the warning chip and the dashed spill marker both show.
	const overflowId = await makeResume("Game Developer Resume", (data) => {
		const job = data.sections.experience.items[0];
		const extraJob = (n, company, position, location, period, start, end) => ({
			...structuredClone(job),
			id: `019bef5a-93e4-7746-ad39-b6000000000${n}`,
			company,
			position,
			location,
			period,
			dates: { start, end, present: false },
			roles: [],
			description:
				"<ul><li><p>Built gameplay prototypes with designers and artists, then turned the strongest into production features.</p></li><li><p>Profiled frame time on target hardware and removed the worst hitches before each milestone.</p></li><li><p>Wrote tools that let level designers place encounters without waiting on engineering.</p></li></ul>",
		});
		data.sections.experience.items.push(
			extraJob(
				1,
				"Harbourlight Studio",
				"Game Developer",
				"Portland, OR",
				"June 2019 – February 2022",
				"2019-06",
				"2022-02",
			),
			extraJob(
				2,
				"Northwind Games",
				"Junior Game Developer",
				"Austin, TX",
				"January 2017 – May 2019",
				"2017-01",
				"2019-05",
			),
		);
		const award = data.sections.awards.items[0];
		const extraAward = (n, title, awarder, date) => {
			const item = {
				...structuredClone(award),
				id: `019bef5a-93e4-7746-ad39-b7000000000${n}`,
				title,
				awarder,
				date,
				description:
					"<p>Recognised by the team for steady, generous work that made the whole project easier to ship on time.</p>",
			};
			delete item.dates;
			return item;
		};
		data.sections.awards.items.push(
			extraAward(1, "Best Prototype - Spring Game Jam", "Spring Game Jam", "March 2020"),
			extraAward(2, "Community Choice Award", "Indie Showcase", "October 2019"),
			extraAward(3, "Mentor of the Year", "Northwind Games", "June 2018"),
		);
	});
	await openEditor(overflowId);
	const chipText = await page.evaluate(() => document.body.innerText.match(/[^\n]*(runs over|Runs to)[^\n]*/g));
	console.log("overflow chip:", chipText);
	if (!chipText?.length) throw new Error("Overflow chip did not appear");
	const chipBox = await page.evaluate(() => {
		const el = [...document.querySelectorAll("span")].find((e) => /runs over|Runs to/.test(e.textContent ?? ""));
		const r = el.getBoundingClientRect();
		return { x: r.x, y: r.y, width: r.width, height: r.height };
	});
	await capture(scenes["overflow-chip"], {
		x: Math.round(chipBox.x + chipBox.width / 2 - scenes["overflow-chip"].width / 2),
		y: Math.round(chipBox.y),
		width: scenes["overflow-chip"].width,
		height: scenes["overflow-chip"].height,
	});

	// Page boundary: scroll the canvas so a dashed spill marker sits mid-frame.
	const marker = await page.evaluate(() => {
		const captions = [...document.querySelectorAll("figcaption")].filter(
			(e) => getComputedStyle(e).borderTopStyle === "dashed",
		);
		return captions.map((e) => e.textContent.trim());
	});
	console.log("spill markers:", marker);
	if (!marker.length) throw new Error("No dashed spill marker found");
	await page.evaluate(() => {
		const captions = [...document.querySelectorAll("figcaption")].filter(
			(e) => getComputedStyle(e).borderTopStyle === "dashed",
		);
		const target = captions[captions.length - 1];
		let scroller = target.parentElement;
		while (scroller && scroller.scrollHeight <= scroller.clientHeight) scroller = scroller.parentElement;
		if (!scroller) return;
		const delta = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
		scroller.scrollTop += delta - 520;
	});
	await page.waitForTimeout(1500);
	await settle();
	await capture(scenes["page-boundary-marker"]);

	// Custom CSS autocomplete + Layout section menu, on the unmodified sample.
	const sampleId = await makeResume("Game Developer Resume");
	await openEditor(sampleId);
	await page.getByText("Design", { exact: true }).first().click();
	await page.waitForTimeout(1000);
	await page.getByText("Custom CSS", { exact: true }).first().click();
	await page.waitForTimeout(1500);
	await page.locator(".cm-content").first().click();
	await page.keyboard.type("Senior", { delay: 60 });
	await page.locator(".cm-tooltip-autocomplete").waitFor({ timeout: 30000 });
	const suggestions = await page.locator(".cm-tooltip-autocomplete").innerText();
	console.log("entry suggestions:", suggestions.replace(/\n/g, " | "));
	if (!suggestions.includes("›")) throw new Error("Autocomplete did not offer section entries");
	await settle();
	await capture(scenes["find-an-entry-by-name"]);
	await page.keyboard.press("Escape");

	await page.getByRole("button", { name: "Layout", exact: true }).click();
	await page.waitForTimeout(1500);
	await page.getByRole("button", { name: "Move or set up Experience", exact: true }).click();
	await page.getByText("Move to another page", { exact: true }).waitFor({ timeout: 30000 });
	await settle();
	const menuBox = await page.evaluate(() => {
		const el = [...document.querySelectorAll("*")].find(
			(e) =>
				e.childNodes.length &&
				[...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() === "Move to another page"),
		);
		let menu = el;
		while (menu && !menu.textContent.includes("Start on a new page")) menu = menu.parentElement;
		const r = menu.getBoundingClientRect();
		const item = el.getBoundingClientRect();
		return { menuX: r.x, menuWidth: r.width, itemY: item.y };
	});
	await capture(scenes["layout-move-to-menu"], {
		x: Math.round(menuBox.menuX + menuBox.menuWidth / 2 - scenes["layout-move-to-menu"].width / 2),
		y: Math.round(menuBox.itemY - 34),
		width: scenes["layout-move-to-menu"].width,
		height: scenes["layout-move-to-menu"].height,
	});

	// Pikachu header with no contact details: name only in the coloured band.
	const pikachuId = await makeResume("Jordan Rivera Resume", (data) => {
		data.metadata.template = "pikachu";
		data.picture = { ...data.picture, hidden: true, url: "" };
		data.basics = {
			name: "Jordan Rivera",
			headline: "",
			email: "",
			phone: "",
			location: "",
			website: { url: "", label: "" },
			customFields: [],
		};
	});
	await openEditor(pikachuId);
	// Find the coloured header band by scanning the first page canvas for the
	// template's primary colour, then clip it and scale to the original size.
	const band = await page.evaluate(() => {
		const canvas = document.querySelector("canvas");
		const ctx = canvas.getContext("2d");
		const { width, height } = canvas;
		const scanHeight = Math.min(height, 400);
		const pixels = ctx.getImageData(0, 0, width, scanHeight).data;
		const isBandBlue = (x, y) => {
			const i = (y * width + x) * 4;
			const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
			return b > 120 && b > r + 40 && g > r + 20;
		};
		// The header band is a solid block: its rows are mostly blue, unlike the
		// blue section headings and links further down the page. Take the first
		// tall run of such rows, so a blue divider line below cannot extend it.
		let minX = width;
		let minY = height;
		let maxX = 0;
		let maxY = 0;
		for (let y = 0; y < scanHeight; y++) {
			let rowMin = width;
			let rowMax = 0;
			let blue = 0;
			for (let x = 0; x < width; x++) {
				if (!isBandBlue(x, y)) continue;
				blue++;
				if (x < rowMin) rowMin = x;
				if (x > rowMax) rowMax = x;
			}
			if (blue < width * 0.4) {
				if (maxY - minY > 20) break;
				minX = width;
				minY = height;
				maxX = 0;
				maxY = 0;
				continue;
			}
			if (rowMin < minX) minX = rowMin;
			if (rowMax > maxX) maxX = rowMax;
			if (y < minY) minY = y;
			if (y > maxY) maxY = y;
		}
		if (maxX === 0) throw new Error("Pikachu header band not found on the page canvas");
		const rect = canvas.getBoundingClientRect();
		const sx = rect.width / width;
		const sy = rect.height / height;
		return {
			x: rect.x + minX * sx,
			y: rect.y + minY * sy,
			width: (maxX - minX + 1) * sx,
			height: (maxY - minY + 1) * sy,
		};
	});
	console.log("pikachu band:", band);
	await capture(
		scenes["empty-pikachu-header"],
		{
			x: Math.round(band.x),
			y: Math.round(band.y),
			width: Math.round(band.width),
			height: Math.round(band.height),
		},
		true,
	);
} finally {
	await browser.close();
}
