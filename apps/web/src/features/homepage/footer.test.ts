import { expect, it } from "vite-plus/test";
import { getDocsUrl } from "./docs-url";

it("links footer resources to the documentation in the interface language, with English fallback", () => {
	expect(getDocsUrl("it-IT", "/getting-started")).toBe("https://agent4jobs.mintlify.site/it/getting-started");
	expect(getDocsUrl("ro-RO")).toBe("https://agent4jobs.mintlify.site/ro");
	expect(getDocsUrl("fr-FR", "/changelog")).toBe("https://agent4jobs.mintlify.site/fr/changelog");
	expect(getDocsUrl("es-ES", "/self-hosting/docker")).toBe("https://agent4jobs.mintlify.site/es/self-hosting/docker");
	expect(getDocsUrl("de-DE", "/legal/privacy-policy")).toBe("https://agent4jobs.mintlify.site/de/legal/privacy-policy");
	expect(getDocsUrl("en-US", "/getting-started")).toBe("https://agent4jobs.mintlify.site/getting-started");
	expect(getDocsUrl("ja-JP", "/getting-started")).toBe("https://agent4jobs.mintlify.site/getting-started");
	expect(getDocsUrl(undefined)).toBe("https://agent4jobs.mintlify.site");
});
