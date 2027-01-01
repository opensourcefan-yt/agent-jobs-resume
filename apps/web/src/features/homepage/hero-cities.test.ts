import { describe, expect, it } from "vitest";
import { supportedLocales } from "@reactive-resume/utils/locale";
import { getHeroCities, heroCityLists } from "./hero-cities";

describe("getHeroCities", () => {
	it("covers every supported locale with at least five unique cities", () => {
		expect(supportedLocales).toHaveLength(55);
		expect(Object.keys(heroCityLists)).toEqual([...supportedLocales]);
		for (const locale of supportedLocales) {
			const cities = getHeroCities(locale);
			expect(cities.length, locale).toBeGreaterThanOrEqual(5);
			expect(new Set(cities).size, locale).toBe(cities.length);
		}
	});

	it("keeps the approved Italian and Romanian samples", () => {
		expect(getHeroCities("it-IT")).toEqual([
			"Genova",
			"Milano",
			"Roma",
			"Torino",
			"Napoli",
			"Bologna",
			"Firenze",
			"Venezia",
		]);
		expect(getHeroCities("ro-RO")).toContain("Galați");
		expect(getHeroCities("ro-RO")[0]).toBe("București");
	});

	it("uses the declared region for shared languages", () => {
		expect(getHeroCities("en-GB")[0]).toBe("London");
		expect(getHeroCities("en-US")[0]).toBe("New York");
		expect(getHeroCities("en")).toEqual(getHeroCities("en-US"));
		expect(getHeroCities("pt-BR")[0]).toBe("São Paulo");
		expect(getHeroCities("pt-PT")[0]).toBe("Lisboa");
		expect(getHeroCities("pt")).toEqual(getHeroCities("pt-BR"));
		expect(getHeroCities("zh-CN")[0]).toBe("北京");
		expect(getHeroCities("zh-TW")[0]).toBe("臺北");
		expect(getHeroCities("zh")).toEqual(getHeroCities("zh-CN"));
	});

	it("uses country cities, never localized Genoa, beyond the sample", () => {
		expect(getHeroCities("fr-FR")).toEqual(["Paris", "Marseille", "Lyon", "Toulouse", "Nice"]);
		expect(getHeroCities("fr")).toEqual(getHeroCities("fr-FR"));
		expect(getHeroCities("fr-FR")).not.toContain("Gênes");
		expect(getHeroCities("de-DE")).toEqual(["Berlin", "Hamburg", "München", "Köln", "Frankfurt am Main"]);
		expect(getHeroCities("de")).toEqual(getHeroCities("de-DE"));
		expect(getHeroCities("de-DE")).not.toContain("Genua");
		expect(getHeroCities("ja-JP")).toEqual(["東京", "横浜", "大阪", "名古屋", "福岡"]);
		expect(getHeroCities("ja")).toEqual(getHeroCities("ja-JP"));
		expect(getHeroCities("ja-JP")).not.toContain("ジェノヴァ");
		expect(getHeroCities("ar-SA")).toEqual(["الرياض", "جدة", "مكة المكرمة", "المدينة المنورة", "الدمام"]);
		expect(getHeroCities("ar")).toEqual(getHeroCities("ar-SA"));
		expect(getHeroCities("ar-SA")).not.toContain("جنوة");
		expect(getHeroCities("sr-SP")[0]).toBe("Београд");
	});
});
