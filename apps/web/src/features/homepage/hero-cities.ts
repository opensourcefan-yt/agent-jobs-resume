/**
 * Decorative hero city sample for English, Italian and Romanian.
 * English uses the locale region when present. Plain English falls back to en-US.
 * Other locales keep the existing translated Genoa fragment until their city lists are approved.
 */
const cityLists = {
	"en-GB": ["London", "Manchester", "Birmingham", "Leeds", "Glasgow"],
	"en-US": ["New York", "Los Angeles", "Chicago", "Houston", "Phoenix"],
	"it-IT": ["Genova", "Milano", "Roma", "Torino", "Napoli", "Bologna", "Firenze", "Venezia"],
	"ro-RO": ["București", "Cluj-Napoca", "Timișoara", "Iași", "Constanța", "Galați"],
} as const;

export function getHeroCities(locale: string | undefined, fallbackCity: string): readonly string[] {
	if (!locale) return cityLists["en-US"];
	const normalized = locale.replace("_", "-");
	const language = normalized.split("-")[0]?.toLowerCase();
	if (language === "it") return cityLists["it-IT"];
	if (language === "ro") return cityLists["ro-RO"];
	if (language === "en") {
		return normalized.toLowerCase() === "en-gb" ? cityLists["en-GB"] : cityLists["en-US"];
	}
	return [fallbackCity];
}
