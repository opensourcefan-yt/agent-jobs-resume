// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vite-plus/test";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { AuthResumePapers } from "./resume-papers";
import { HumanAgentTabProvider, useHumanAgentTab } from "@/features/agent-profile/human-agent-tab";

function AgentButton() {
	const state = useHumanAgentTab();
	return <button onClick={() => state?.setTab("agent")}>Agent tab</button>;
}

afterEach(cleanup);

it("puts Davide in front for Human and OSFO in front for Agent", () => {
	i18n.loadAndActivate({ locale: "en", messages: {} });
	const { container } = render(
		<I18nProvider i18n={i18n}>
			<HumanAgentTabProvider>
				<AgentButton />
				<AuthResumePapers />
			</HumanAgentTabProvider>
		</I18nProvider>,
	);

	expect(container.querySelector("[data-auth-resume-papers]")?.getAttribute("data-auth-resume-papers")).toBe("human");
	expect(container.querySelector('[data-resume="davide"]')?.className).toContain("z-10");
	expect(container.querySelector('[data-resume="osfo"]')?.className).toContain("z-0");
	expect(container.querySelector('[data-resume="davide"] img')?.getAttribute("src")).toBe(
		"/templates/thumb/davide-savo.webp",
	);
	expect(container.querySelector('[data-resume="osfo"] img')?.getAttribute("src")).toBe("/templates/thumb/osfo.webp");

	fireEvent.click(screen.getByRole("button", { name: "Agent tab" }));

	expect(container.querySelector("[data-auth-resume-papers]")?.getAttribute("data-auth-resume-papers")).toBe("agent");
	expect(container.querySelector('[data-resume="osfo"]')?.className).toContain("z-10");
	expect(container.querySelector('[data-resume="davide"]')?.className).toContain("z-0");
});
