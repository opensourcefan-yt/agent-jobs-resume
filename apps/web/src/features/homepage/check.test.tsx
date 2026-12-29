import { cleanup, render } from "@testing-library/react";
// @vitest-environment happy-dom
// @vitest-environment-options {"url":"https://localhost:3000"}
import { afterEach, expect, it } from "vite-plus/test";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from "@tanstack/react-router";
import { Check } from "./check";
import { loadLocale } from "@/libs/locale";

afterEach(() => {
	cleanup();
});

// The lens shows the same resume as the page under it: Davide's, in every section.
it("parses the visible Davide resume, with no leftover sample data", async () => {
	const router = createRouter({
		routeTree: createRootRoute(),
		history: createMemoryHistory({ initialEntries: ["/"] }),
	});
	await router.load();
	await loadLocale("en-US");

	const { container } = render(
		<RouterContextProvider router={router}>
			<I18nProvider i18n={i18n}>
				<Check />
			</I18nProvider>
		</RouterContextProvider>,
	);

	const lens = container.querySelector(".check-lens");
	expect(lens).not.toBeNull();
	const text = lens?.textContent ?? "";

	for (const expected of [
		"Davide Savo",
		"Genoa, Italy",
		"github.com/opensourcefan-yt",
		"Help Desk, first level",
		"Help Desk, second and third level",
		"Client workstation technician",
		"Information forensics training",
		"help desk, workstations, windows, linux and omarchy, android, ai agents, open source",
		"italian (native), romanian (a1), english (b1/b2)",
	]) {
		expect(text.toLowerCase()).toContain(expected.toLowerCase());
	}

	for (const leftover of ["Lisbon", "Porto", "Portuguese", "Design systems", "Figma", "opensourcefan.pages.dev"]) {
		expect(text).not.toContain(leftover);
	}
});
