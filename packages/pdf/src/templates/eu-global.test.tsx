import { readFile, writeFile } from "node:fs/promises";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import { act, createElement } from "react";
import { createAlexSampleResumeData, createDavideSampleResumeData } from "@reactive-resume/schema/resume/sample";
import { ResumeDocument } from "../document";
import { renderToBuffer } from "../forme/testing";

afterEach(() => vi.unstubAllGlobals());

const render = async (
	template: "eu" | "global",
	mutate?: (data: ReturnType<typeof createAlexSampleResumeData>) => void,
) => {
	const photo = await readFile(new URL("../../../../apps/web/public/photos/sample-picture.jpg", import.meta.url));
	vi.stubGlobal(
		"fetch",
		vi.fn(async (source: string) =>
			source === "/photos/sample-picture.jpg" ? new Response(photo) : new Response(null, { status: 404 }),
		),
	);
	const data = createAlexSampleResumeData(template);
	mutate?.(data);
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
		let images = 0;
		for (let i = 1; i <= doc.numPages; i++) {
			const page = await doc.getPage(i);
			const content = await page.getTextContent();
			text += content.items.map((item) => ("str" in item ? item.str : "")).join(" ");
			const operators = await page.getOperatorList();
			images += operators.fnArray.filter((fn) => fn === OPS.paintImageXObject).length;
		}
		return { bytes, images, text: text.replace(/\s+/g, " ") };
	} finally {
		await task.destroy();
	}
};

describe("Europass and Global templates", () => {
	it("keeps Davide's sample photo-free while Alex keeps the Europass example photo", () => {
		expect(createDavideSampleResumeData("eu").picture).toMatchObject({ hidden: true, url: "" });
		expect(createDavideSampleResumeData("global").picture).toMatchObject({ hidden: true, url: "" });
		expect(createAlexSampleResumeData("eu").picture).toMatchObject({
			hidden: false,
			url: "/photos/sample-picture.jpg",
		});
		expect(createAlexSampleResumeData("global").picture.hidden).toBe(true);
	});
	it("renders Europass-compatible prototype with declaration", async () => {
		const { bytes, images, text } = await render("eu");
		expect(bytes.length).toBeGreaterThan(1000);
		expect(images).toBeGreaterThan(0);
		expect(text).toContain("Alex Morgan");
		expect(text).not.toContain("Davide Savo");
		expect(text).toContain("not an official Europass document");
		expect(text).toContain("PERSONAL INFORMATION");
		expect(text).toContain("WORK EXPERIENCE");
		expect(text).toContain("EDUCATION AND TRAINING");
		expect(text).toContain("PERSONAL SKILLS");
		expect(text).toContain("Mother tongue");
		expect(text).toContain("B1");
		expect(text).toContain("B2");
		expect(text).toContain("Digital competence");
		expect(text).toContain("Signature");
		expect(text).toContain("Lead Product Designer");
		expect(text).toContain("Product Designer");
		expect(text).toContain("BA, Communication Design");
		expect(text).not.toContain("Freelance software quality tester");
		expect(text).not.toContain("Picker / driver");
		expect(text).not.toContain("ECDL");
		expect(text).not.toContain("LinkedIn");
		expect(text).toContain("4JR");
		expect(text).not.toContain("SIMTEL");
		expect(text).not.toContain("University of Genoa");
	});
	it("renders Europass labels in the resume locale and keeps a typed section title", async () => {
		const { text } = await render("eu", (data) => {
			data.metadata.page.locale = "it-IT";
			data.sections.experience.title = "Il mio percorso";
		});
		expect(text).toContain("INFORMAZIONI PERSONALI");
		expect(text).toContain("IL MIO PERCORSO");
		expect(text).toContain("ISTRUZIONE E FORMAZIONE");
		expect(text).toContain("COMPETENZE PERSONALI");
		expect(text).toContain("Lingua madre");
		expect(text).toContain("DICHIARAZIONE");
		expect(text).not.toContain("WORK EXPERIENCE");
	});
	it("keeps Europass digital skills when the languages section is off the page", async () => {
		const { text } = await render("eu", (data) => {
			data.metadata.layout.pages = [{ fullWidth: true, main: ["summary", "experience", "skills"], sidebar: [] }];
		});
		expect(text).toContain("Digital competence");
		expect(text).toContain("Design systems");
	});
	it("prints Europass experience roles", async () => {
		const { text } = await render("eu", (data) => {
			const first = data.sections.experience.items[0];
			if (first)
				first.roles = [
					{ id: "role-1", position: "Design lead", period: "2025 - Present", description: "<p>Escalations.</p>" },
				];
		});
		expect(text).toContain("Design lead");
		expect(text).toContain("Escalations.");
	});
	it("prints Europass custom contact fields", async () => {
		const { text } = await render("eu", (data) => {
			data.basics.customFields = [{ id: "cf-1", icon: "", text: "Driving licence B", link: "" }];
		});
		expect(text).toContain("Driving licence B");
	});
	it("renders Global ATS prototype without declaration", async () => {
		const { bytes, images, text } = await render("global");
		expect(bytes.length).toBeGreaterThan(1000);
		expect(images).toBe(0);
		expect(text).toContain("Alex Morgan");
		expect(text).not.toContain("Davide Savo");
		expect(text).toContain("Lead Product Designer");
		expect(text).not.toContain("SIMTEL");
		expect(text).not.toContain("University of Genoa");
		expect(text).not.toContain("Europass");
	});
});
