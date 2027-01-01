import type { ResumeData } from "@reactive-resume/schema/resume/data";
import { describe, expect, it } from "vite-plus/test";
import { getResumeSocialMeta } from "./social-meta";

const buildData = (overrides: { name?: string; headline?: string; summary?: string }): ResumeData =>
	({
		basics: { name: overrides.name ?? "", headline: overrides.headline ?? "" },
		summary: { content: overrides.summary ?? "" },
	}) as ResumeData;

describe("getResumeSocialMeta", () => {
	it("puts name and headline on separate lines in the page title", () => {
		const meta = getResumeSocialMeta(buildData({ name: "Davide Savo", headline: "Help Desk Specialist" }));

		expect(meta.title).toBe(`Davide Savo${"\u00a0".repeat(16)}Help Desk Specialist`);
	});

	it("strips markup and collapses whitespace out of the summary", () => {
		const meta = getResumeSocialMeta(
			buildData({ name: "Jane", summary: "<p>Builds   <strong>systems</strong>\n\nat scale.</p>" }),
		);

		expect(meta.description).toBe("Builds systems at scale.");
	});

	it("truncates a long summary on a word boundary", () => {
		const meta = getResumeSocialMeta(buildData({ name: "Jane", summary: "word ".repeat(80) }));

		expect(meta.description.length).toBeLessThanOrEqual(161);
		expect(meta.description.endsWith("word…")).toBe(true);
	});
});
