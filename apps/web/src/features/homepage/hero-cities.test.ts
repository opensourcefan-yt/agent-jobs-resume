import { describe, expect, it } from "vitest";
import { getHeroCities } from "./hero-cities";

describe("getHeroCities", () => {
	it("uses Italian cities for Italian", () => {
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
	});

	it("uses Romanian cities for Romanian", () => {
		expect(getHeroCities("ro-RO", "Genova")).toContain("Galați");
		expect(getHeroCities("ro-RO", "Genova")[0]).toBe("București");
	});

	it("uses the English locale region and declares en-US as plain English fallback", () => {
		expect(getHeroCities("en-GB", "Genoa")[0]).toBe("London");
		expect(getHeroCities("en-US", "Genoa")[0]).toBe("New York");
		expect(getHeroCities("en", "Genoa")).toEqual(getHeroCities("en-US", "Genoa"));
	});

	it("keeps the existing translated city outside the sample locales", () => {
		expect(getHeroCities("fr-FR", "Gênes")).toEqual(["Gênes"]);
	});
});
