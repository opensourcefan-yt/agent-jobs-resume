const docsBaseUrl = "https://agent4jobs.mintlify.site";
// The documentation exists in English plus these languages; every other interface language falls back to English.
const docsLanguages = new Set(["it", "ro", "fr", "es", "de"]);

export function getDocsUrl(locale: string | undefined, path = ""): string {
	const language = locale?.split("-")[0]?.toLowerCase();
	const prefix = language && docsLanguages.has(language) ? `/${language}` : "";
	return `${docsBaseUrl}${prefix}${path}`;
}
