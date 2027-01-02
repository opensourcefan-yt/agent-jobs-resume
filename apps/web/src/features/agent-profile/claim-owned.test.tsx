// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AgentClaimNeedsYou } from "./claim";

const agent = {
	id: "agent-1",
	handle: "osfo",
	name: "OSFO (OpenSourceFanOfficial)",
	description: "Agent",
	status: "active",
	ownerUserId: "human-1",
	isPublic: false,
	publicApprovedAt: null,
	publicOwnerLabel: "",
	moderationLevel: 0,
	moderationSource: null,
	moderationReason: "",
	moderatedAt: null,
	limitedUntil: null,
	createdAt: new Date(),
	updatedAt: new Date(),
};

vi.mock("@/libs/orpc/client", () => ({
	orpc: {
		agentProfiles: {
			previewClaim: {
				queryOptions: () => ({
					queryKey: ["agent-preview"],
					queryFn: async () => {
						throw new Error("already used");
					},
				}),
			},
			listMine: {
				queryOptions: () => ({
					queryKey: ["agent-mine"],
					queryFn: async () => ({ agents: [{ agent, credential: null }] }),
				}),
				key: () => ["agent-mine"],
			},
			getOwnedResume: {
				queryOptions: () => ({ queryKey: ["agent-resume"], queryFn: async () => ({ agent, resume: null }) }),
			},
			listOwnedProofs: {
				queryOptions: () => ({ queryKey: ["agent-proofs"], queryFn: async () => ({ agent, proofs: [] }) }),
				key: () => ["agent-proofs"],
			},
			approveClaim: { mutationOptions: () => ({}) },
			rejectClaim: { mutationOptions: () => ({}) },
			issueCredential: { mutationOptions: () => ({}) },
			rotateCredential: { mutationOptions: () => ({}) },
			revokeCredential: { mutationOptions: () => ({}) },
			suspend: { mutationOptions: () => ({}) },
			reactivate: { mutationOptions: () => ({}) },
			reviewOwnedProof: { mutationOptions: () => ({}) },
			publishPublicPage: { mutationOptions: () => ({}) },
			unpublishPublicPage: { mutationOptions: () => ({}) },
			appealModeration: { mutationOptions: () => ({}) },
		},
	},
}));

afterEach(() => {
	cleanup();
	window.sessionStorage.clear();
});

it("shows owned active agents even when the claim link was already used", async () => {
	i18n.loadAndActivate({ locale: "en", messages: {} });
	window.sessionStorage.setItem("agent4jobs.agent-claim", "synthetic-claim-code-for-tests-only-123456");
	render(
		<I18nProvider i18n={i18n}>
			<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
				<AgentClaimNeedsYou />
			</QueryClientProvider>
		</I18nProvider>,
	);

	expect(await screen.findByText(/already used/)).toBeTruthy();
	expect(await screen.findByText(/OSFO \(OpenSourceFanOfficial\)/)).toBeTruthy();
	expect(screen.getByRole("button", { name: "Issue limited key" })).toBeTruthy();
});
