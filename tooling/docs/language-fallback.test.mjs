import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vite-plus/test";
import { absentLanguageFallbacks, missingLanguageFallbacks, syncLanguageFallbacks } from "./language-fallback.mjs";

const roots = [];
afterEach(async () => {
	await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function fixture() {
	const root = await mkdtemp(join(tmpdir(), "rr-docs-fallback-"));
	roots.push(root);
	for (const path of ["docs/guides", "docs/ro/guides"]) await mkdir(join(root, path), { recursive: true });
	await writeFile(join(root, "docs/guides/start.mdx"), "# Start");
	await writeFile(join(root, "docs/guides/new-page.mdx"), "# New");
	await writeFile(join(root, "docs/ro/guides/start.mdx"), "# Start ro");
	await writeFile(
		join(root, "docs/docs.json"),
		JSON.stringify({
			navigation: {
				languages: [
					{ language: "en", tabs: [{ groups: [{ pages: ["guides/start", "guides/new-page"] }] }] },
					{ language: "ro", tabs: [{ groups: [{ pages: ["ro/guides/start"] }] }] },
				],
			},
			redirects: [
				{ source: "/old", destination: "/guides/start" },
				{ source: "/ro/guides/start", destination: "/guides/start", permanent: false },
			],
		}),
	);
	return root;
}

test("only the missing Romanian page falls back to English, existing pages untouched", async () => {
	const root = await fixture();
	const { missing, redirects } = await missingLanguageFallbacks(root);
	expect(missing).toEqual([{ language: "ro", page: "guides/new-page" }]);
	expect(redirects).toContainEqual({
		source: "/ro/guides/new-page",
		destination: "/guides/new-page",
		permanent: false,
	});
	expect(redirects).not.toContainEqual({ source: "/ro/:slug*", destination: "/:slug*", permanent: false });
});

test("sync keeps manual redirects and drops the stale fallback for a translated page", async () => {
	const root = await fixture();
	const { changed } = await syncLanguageFallbacks(root, { write: true });
	expect(changed).toBe(true);
	const docsJson = JSON.parse(await readFile(join(root, "docs/docs.json"), "utf8"));
	expect(docsJson.redirects[0]).toEqual({ source: "/old", destination: "/guides/start" });
	expect(docsJson.redirects).toContainEqual({
		source: "/ro/guides/new-page",
		destination: "/guides/new-page",
		permanent: false,
	});
	expect(docsJson.redirects).not.toContainEqual({
		source: "/ro/guides/start",
		destination: "/guides/start",
		permanent: false,
	});
});

test("absent languages fall back to the same English page, published languages untouched", () => {
	const redirects = absentLanguageFallbacks({
		navigation: { languages: [{ language: "en" }, { language: "it" }, { language: "ro" }] },
	});
	expect(redirects).toContainEqual({
		source: "/pt",
		destination: "/community/language-not-available",
		permanent: false,
	});
	expect(redirects).toContainEqual({ source: "/pt/:slug*", destination: "/:slug*", permanent: false });
	expect(redirects).toContainEqual({ source: "/nl/:slug*", destination: "/:slug*", permanent: false });
	for (const language of ["en", "it", "ro"])
		expect(redirects.some((redirect) => redirect.source.startsWith(`/${language}`))).toBe(false);
});
