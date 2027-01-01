import { describe, expect, it } from "vitest";
import { heroPlatforms, heroRotationMs, heroSystems } from "./hero-platforms";

describe("heroPlatforms", () => {
	it("keeps the approved platform sequence", () => {
		expect(heroPlatforms).toEqual(["Linux", "Windows", "Mac", "Android", "iOS", "Web"]);
	});

	it("keeps the approved system sequence", () => {
		expect(heroSystems).toEqual(["AI OS", "IoT", "Hardware"]);
	});

	it("keeps the approved rotation timings", () => {
		expect(heroRotationMs).toEqual({ cities: 2500, platforms: 3500, systems: 4500 });
	});
});
