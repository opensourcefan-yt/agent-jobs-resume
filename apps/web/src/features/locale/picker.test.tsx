// @vitest-environment happy-dom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vite-plus/test";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { LanguagePicker } from "./picker";

describe("LanguagePicker", () => {
	it("shows the current language and opens the supported language list", async () => {
		i18n.loadAndActivate({ locale: "it-IT", messages: {} });
		render(
			<I18nProvider i18n={i18n}>
				<LanguagePicker />
			</I18nProvider>,
		);

		const trigger = screen.getByRole("combobox", { name: /Language:/ });
		expect(trigger).toHaveTextContent("Italiano");
		await userEvent.click(trigger);
		expect(await screen.findByPlaceholderText("Search…")).toBeInTheDocument();
		expect(screen.getByText("Română")).toBeInTheDocument();
	});
});
