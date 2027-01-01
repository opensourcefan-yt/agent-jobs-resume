import { describe, expect, it } from "vitest";
import { heroPlatforms, heroSystems } from "./hero-platforms";

describe("heroPlatforms", () => {
	it("keeps the approved platform sequence", () => {
		expect(heroPlatforms).toEqual(["Linux", "Windows", "Mac", "Android", "iOS", "Web"]);
	});

	it("keeps the approved system sequence", () => {
		expect(heroSystems).toEqual(["Omarchy", "Deepin", "ChromeOS"]);
	});
});
