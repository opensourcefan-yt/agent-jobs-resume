import { describe, expect, it } from "vitest";
import { supportedLocales } from "@reactive-resume/utils/locale";
import { getHeroCities, heroCityLists } from "./hero-cities";

describe("getHeroCities", () => {
	it("covers every supported locale with at least five unique cities", () => {
		expect(supportedLocales).toHaveLength(55);
		expect(Object.keys(heroCityLists)).toEqual([...supportedLocales]);
		for (const locale of supportedLocales) {
			const cities = getHeroCities(locale, "Fallback");
			expect(cities.length, locale).toBeGreaterThanOrEqual(5);
			expect(new Set(cities).size, locale).toBe(cities.length);
			expect(cities, locale).not.toContain("Fallback");
		}
	});

	it("keeps the approved Italian and Romanian samples", () => {
		expect(getHeroCities("it-IT", "Genova")).toEqual([
			"Genova",
			"Milano",
			"Roma",
			"Torino",
			"Napoli",
			"Bologna",
			"Firenze",
			"Venezia",
		]);
		expect(getHeroCities("ro-RO", "Genova")).toContain("Galați");
		expect(getHeroCities("ro-RO", "Genova")[0]).toBe("București");
	});

	it("uses the declared region for shared languages", () => {
		expect(getHeroCities("en-GB", "Genoa")[0]).toBe("London");
		expect(getHeroCities("en-US", "Genoa")[0]).toBe("New York");
		expect(getHeroCities("en", "Genoa")).toEqual(getHeroCities("en-US", "Genoa"));
		expect(getHeroCities("pt-BR", "Génova")[0]).toBe("São Paulo");
		expect(getHeroCities("pt-PT", "Génova")[0]).toBe("Lisboa");
		expect(getHeroCities("pt", "Génova")).toEqual(getHeroCities("pt-BR", "Génova"));
		expect(getHeroCities("zh-CN", "热那亚")[0]).toBe("北京");
		expect(getHeroCities("zh-TW", "熱那亞")[0]).toBe("臺北");
		expect(getHeroCities("zh", "热那亚")).toEqual(getHeroCities("zh-CN", "热那亚"));
	});

	it("uses local names beyond the sample", () => {
		expect(getHeroCities("fr-FR", "Gênes")[0]).toBe("Paris");
		expect(getHeroCities("ja-JP", "ジェノヴァ")[0]).toBe("東京");
		expect(getHeroCities("ar-SA", "جنوة")[0]).toBe("الرياض");
		expect(getHeroCities("sr-SP", "Ђенова")[0]).toBe("Београд");
	});
});
