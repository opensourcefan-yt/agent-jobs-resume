import { describe, expect, it } from "vitest";
import { heroPlatforms } from "./hero-platforms";

describe("heroPlatforms", () => {
	it("keeps the approved platform sequence", () => {
		expect(heroPlatforms).toEqual(["Linux", "Windows", "Mac", "Android", "iOS", "Web"]);
	});
});
