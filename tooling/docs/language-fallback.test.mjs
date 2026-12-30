import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vite-plus/test";
import { missingLanguageFallbacks, syncLanguageFallbacks } from "./language-fallback.mjs";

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
	expect(redirects).toEqual([{ source: "/ro/guides/new-page", destination: "/guides/new-page", permanent: false }]);
});

test("sync keeps manual redirects and drops the stale fallback for a translated page", async () => {
	const root = await fixture();
	const { changed } = await syncLanguageFallbacks(root, { write: true });
	expect(changed).toBe(true);
	const docsJson = JSON.parse(await readFile(join(root, "docs/docs.json"), "utf8"));
	expect(docsJson.redirects).toEqual([
		{ source: "/old", destination: "/guides/start" },
		{ source: "/ro/guides/new-page", destination: "/guides/new-page", permanent: false },
	]);
});
