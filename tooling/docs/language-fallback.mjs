import { access, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Mintlify has no built-in "missing translation falls back to the default
 * language" switch, and a wildcard redirect such as /ro/:slug* -> /:slug*
 * would also hijack the Romanian pages that do exist. The safe equivalent is
 * one explicit, temporary redirect per page that is actually missing in a
 * language: /ro/<page> -> /<page> (English, the default language).
 * Temporary (307), not permanent, so browsers do not cache the fallback
 * after the translation is published and the redirect is removed.
 */

function navigationPages(node, pages = []) {
	if (Array.isArray(node)) {
		for (const item of node) navigationPages(item, pages);
	} else if (node && typeof node === "object") {
		for (const [key, value] of Object.entries(node)) {
			if (key === "pages" && Array.isArray(value)) {
				for (const page of value) if (typeof page === "string") pages.push(page);
			} else if (["tabs", "groups", "anchors", "dropdowns", "versions", "products"].includes(key)) {
				navigationPages(value, pages);
			}
		}
	}
	return pages;
}

export function languageConfig(docsJson) {
	const languages = docsJson.navigation?.languages ?? [];
	const fallback = languages.find((entry) => entry.default) ?? languages[0];
	return { languages, fallback };
}

const exists = (path) =>
	access(path).then(
		() => true,
		() => false,
	);

/** Redirects needed so every default-language page missing in another language falls back to English. */
export async function missingLanguageFallbacks(root) {
	const docs = resolve(root, "docs");
	const docsJson = JSON.parse(await readFile(resolve(docs, "docs.json"), "utf8"));
	const { languages, fallback } = languageConfig(docsJson);
	if (!fallback) return { docsJson, redirects: [], missing: [] };

	const prefix = fallback.language === "en" ? "" : `${fallback.language}/`;
	const defaultPages = navigationPages(fallback).map((page) =>
		prefix && page.startsWith(prefix) ? page.slice(prefix.length) : page,
	);
	const missing = [];
	for (const entry of languages) {
		if (entry === fallback) continue;
		for (const page of defaultPages) {
			if (!(await exists(resolve(docs, entry.language, `${page}.mdx`)))) {
				missing.push({ language: entry.language, page });
			}
		}
	}
	const redirects = missing.map(({ language, page }) => ({
		source: `/${language}/${page}`,
		destination: `/${page}`,
		permanent: false,
	}));
	return { docsJson, redirects, missing };
}

const isFallbackRedirect = (redirect, languages, fallback) =>
	languages.some(
		(entry) =>
			entry !== fallback &&
			redirect.source?.startsWith(`/${entry.language}/`) &&
			redirect.destination === redirect.source.slice(entry.language.length + 1),
	);

/** Merge generated fallbacks into docs.json, dropping stale fallbacks and keeping manual redirects. */
export async function syncLanguageFallbacks(root, { write = false } = {}) {
	const { docsJson, redirects, missing } = await missingLanguageFallbacks(root);
	const { languages, fallback } = languageConfig(docsJson);
	const manual = (docsJson.redirects ?? []).filter((redirect) => !isFallbackRedirect(redirect, languages, fallback));
	const merged = [...manual, ...redirects];
	const changed = JSON.stringify(docsJson.redirects ?? []) !== JSON.stringify(merged);
	if (write && changed) {
		if (merged.length) docsJson.redirects = merged;
		else delete docsJson.redirects;
		await writeFile(resolve(root, "docs/docs.json"), `${JSON.stringify(docsJson, null, "\t")}\n`);
	}
	return { missing, redirects, changed };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const write = process.argv.includes("--write");
	const { missing, changed } = await syncLanguageFallbacks(process.cwd(), { write });
	for (const { language, page } of missing)
		console.log(`Missing ${language} page, English fallback: /${language}/${page} -> /${page}`);
	console.log(
		missing.length
			? `${missing.length} missing translation(s). ${write ? (changed ? "docs.json redirects updated." : "docs.json already in sync.") : "Run with --write to update docs.json redirects."}`
			: "All languages complete: no English fallback redirect needed.",
	);
}
