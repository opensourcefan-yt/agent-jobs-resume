// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vite-plus/test";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { HumanAgentTabs } from "./claim";
import { HumanAgentTabProvider } from "./human-agent-tab";

afterEach(() => {
	cleanup();
	window.sessionStorage.clear();
	window.history.replaceState(null, "", "/auth/login");
});

it("keeps human credentials visible when an agent claim is waiting", () => {
	i18n.loadAndActivate({ locale: "en", messages: {} });
	window.history.replaceState(null, "", "/auth/login#agent-claim=synthetic-claim-code-for-tests-only-123456");

	render(
		<I18nProvider i18n={i18n}>
			<HumanAgentTabProvider>
				<HumanAgentTabs>
					<label>
						Email or username
						<input />
					</label>
				</HumanAgentTabs>
			</HumanAgentTabProvider>
		</I18nProvider>,
	);

	expect(screen.getByLabelText("Email or username")).toBeTruthy();
	expect(screen.getByText(/An agent is waiting for your decision/)).toBeTruthy();
	expect(window.sessionStorage.getItem("agent4jobs.agent-claim")).toBe("synthetic-claim-code-for-tests-only-123456");
	expect(window.location.hash).toBe("");
});
