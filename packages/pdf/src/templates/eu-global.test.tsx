import { readFile, writeFile } from "node:fs/promises";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import { act, createElement } from "react";
import { createDavideSampleResumeData } from "@reactive-resume/schema/resume/sample";
import { ResumeDocument } from "../document";
import { renderToBuffer } from "../forme/testing";

afterEach(() => vi.unstubAllGlobals());

const render = async (template: "eu" | "global") => {
	const photo = await readFile(new URL("../../../../apps/web/public/photos/sample-picture.jpg", import.meta.url));
	vi.stubGlobal(
		"fetch",
		vi.fn(async (source: string) =>
			source === "/photos/sample-picture.jpg" ? new Response(photo) : new Response(null, { status: 404 }),
		),
	);
	const data = createDavideSampleResumeData(template);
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
	it("renders Europass-compatible prototype with declaration", async () => {
		const { bytes, images, text } = await render("eu");
		expect(bytes.length).toBeGreaterThan(1000);
		expect(images).toBeGreaterThan(0);
		expect(text).toContain("Davide Savo");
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
		expect(text).toContain("Help Desk, second and third level");
		expect(text).toContain("Client workstation technician");
		expect(text).toContain("Information forensics training");
		expect(text).not.toContain("Freelance software quality tester");
		expect(text).not.toContain("Picker / driver");
		expect(text).not.toContain("ECDL");
		expect(text).not.toContain("LinkedIn");
		expect(text).toContain("4JR");
		expect(text).toContain("since 1998");
		expect(text).not.toContain("since 1997");
		expect(text).not.toContain("SIMTEL");
		expect(text).not.toContain("University of Genoa");
	});
	it("renders Global ATS prototype without declaration", async () => {
		const { bytes, images, text } = await render("global");
		expect(bytes.length).toBeGreaterThan(1000);
		expect(images).toBe(0);
		expect(text).toContain("Davide Savo");
		expect(text).toContain("Help Desk, first level");
		expect(text).not.toContain("SIMTEL");
		expect(text).not.toContain("University of Genoa");
		expect(text).not.toContain("Europass");
	});
});
