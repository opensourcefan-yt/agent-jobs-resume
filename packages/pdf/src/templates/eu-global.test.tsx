import { writeFile } from "node:fs/promises";
import { describe, expect, it } from "vite-plus/test";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { act, createElement } from "react";
import { sampleResumeData } from "@reactive-resume/schema/resume/sample";
import { ResumeDocument } from "../document";
import { renderToBuffer } from "../forme/testing";

const render = async (template: "eu" | "global", name: string) => {
	const data = structuredClone(sampleResumeData);
	data.basics.name = name;
	data.basics.headline = template === "eu" ? "Help Desk Specialist" : "Product Designer";
	data.metadata.template = template;
	data.metadata.layout.pages = [
		template === "eu"
			? { fullWidth: false, main: ["summary", "experience", "education"], sidebar: ["languages", "skills"] }
			: { fullWidth: true, main: ["summary", "skills", "experience", "education", "languages"], sidebar: [] },
	];
	if (template === "global") data.picture.hidden = true;
	const element = createElement(ResumeDocument, { data, template }) as unknown as Parameters<typeof renderToBuffer>[0];
	let bytes = new Uint8Array();
	await act(async () => {
		bytes = new Uint8Array(await renderToBuffer(element));
	});
	if (process.env.WRITE_TEMPLATE_SAMPLES) {
		await writeFile(new URL(`../../../../apps/web/public/templates/pdf/${template}.pdf`, import.meta.url), bytes);
	}
	const task = getDocument({ data: bytes.slice(), useSystemFonts: true });
	try {
		const doc = await task.promise;
		let text = "";
		for (let i = 1; i <= doc.numPages; i++) {
			const content = await (await doc.getPage(i)).getTextContent();
			text += content.items.map((item) => ("str" in item ? item.str : "")).join(" ");
		}
		return { bytes, text: text.replace(/\s+/g, " ") };
	} finally {
		await task.destroy();
	}
};

describe("Europass and Global templates", () => {
	it("renders Europass-compatible prototype with declaration", async () => {
		const { bytes, text } = await render("eu", "Davide Savo");
		expect(bytes.length).toBeGreaterThan(1000);
		expect(text).toContain("Davide Savo");
		expect(text).toContain("not an official Europass document");
		expect(text).toContain("4JR");
	});
	it("renders Global ATS prototype without declaration", async () => {
		const { bytes, text } = await render("global", "Alex Morgan");
		expect(bytes.length).toBeGreaterThan(1000);
		expect(text).toContain("Alex Morgan");
		expect(text).not.toContain("Europass");
	});
});
