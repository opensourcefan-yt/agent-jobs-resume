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
 *
 * A whole language that is not published yet gets the same treatment with
 * wildcard redirects, one pair per Mintlify-supported language code absent
 * from navigation.languages: /pt -> /community/language-not-available and
 * /pt/:slug* -> /:slug* (the same page in English). Wildcards are safe here
 * because the language has no pages of its own to hijack. When the language
 * is added to navigation, sync drops its pair automatically.
 */

/** Language codes Mintlify accepts in navigation.languages. */
export const MINTLIFY_LANGUAGES = [
	"am",
	"ar",
	"bg",
	"bho",
	"bn",
	"ca",
	"cn",
	"cs",
	"da",
	"de",
	"el",
	"en",
	"es",
	"et",
	"fi",
	"fil",
	"fr",
	"fr-CA",
	"ga",
	"gu",
	"ha",
	"he",
	"hi",
	"hr",
	"hu",
	"id",
	"is",
	"it",
	"ja",
	"ja-JP",
	"jp",
	"kn",
	"ko",
	"lb",
	"lt",
	"lv",
	"ml",
	"mr",
	"mt",
	"nb",
	"nl",
	"no",
	"pl",
	"pt",
	"pt-BR",
	"ro",
	"ru",
	"sk",
	"sl",
	"sr",
	"sv",
	"sw",
	"ta",
	"te",
	"th",
	"tr",
	"uk",
	"uz",
	"vi",
	"zh",
	"zh-CN",
	"zh-Hans",
	"zh-Hant",
	"zh-TW",
];

/** English fallback redirects for every supported language not published in navigation. */
export function absentLanguageFallbacks(docsJson) {
	const { languages, fallback } = languageConfig(docsJson);
	if (!fallback) return [];
	const published = new Set(languages.map((entry) => entry.language));
	const home =
		fallback.language === "en"
			? "/community/language-not-available"
			: `/${fallback.language}/community/language-not-available`;
	return MINTLIFY_LANGUAGES.filter((language) => !published.has(language)).flatMap((language) => [
		{ source: `/${language}`, destination: home, permanent: false },
		{ source: `/${language}/:slug*`, destination: "/:slug*", permanent: false },
	]);
}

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
	const redirects = [
		...absentLanguageFallbacks(docsJson),
		...missing.map(({ language, page }) => ({
			source: `/${language}/${page}`,
			destination: `/${page}`,
			permanent: false,
		})),
	];
	return { docsJson, redirects, missing };
}

const isFallbackRedirect = (redirect, languages, fallback) =>
	MINTLIFY_LANGUAGES.some(
		(language) =>
			(redirect.source === `/${language}` &&
				redirect.destination ===
					(fallback.language === "en"
						? "/community/language-not-available"
						: `/${fallback.language}/community/language-not-available`)) ||
			(redirect.source === `/${language}/:slug*` && redirect.destination === "/:slug*"),
	) ||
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
			: `All published languages complete; absent-language English fallbacks ${changed ? (write ? "updated in docs.json." : "need --write to update docs.json.") : "already in sync."}`,
	);
}
