import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { useCopyToClipboard } from "usehooks-ts";
import {
	AlertDialog,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@reactive-resume/ui/components/alert-dialog";
import { Button } from "@reactive-resume/ui/components/button";
import { Input } from "@reactive-resume/ui/components/input";
import { SegmentedControl, SegmentedControlItem } from "@reactive-resume/ui/components/segmented-control";
import { toast } from "@reactive-resume/ui/components/toast";
import { useHumanAgentTab, type HumanAgentTab } from "./human-agent-tab";
import { orpc } from "@/libs/orpc/client";

const CLAIM_STORAGE_KEY = "agent4jobs.agent-claim";

export function parseAgentClaimHash(hash: string): string | null {
	if (!hash.startsWith("#")) return null;
	const value = new URLSearchParams(hash.slice(1)).get("agent-claim")?.trim();
	return value && value.length >= 32 && value.length <= 128 ? value : null;
}

export function captureAgentClaimFromHash(): string | null {
	if (typeof window === "undefined") return null;
	const claimCode = parseAgentClaimHash(window.location.hash);
	if (claimCode) {
		window.sessionStorage.setItem(CLAIM_STORAGE_KEY, claimCode);
		window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
		return claimCode;
	}
	return window.sessionStorage.getItem(CLAIM_STORAGE_KEY);
}

function clearAgentClaim() {
	window.sessionStorage.removeItem(CLAIM_STORAGE_KEY);
}

export function HumanAgentTabs({ children }: { children: ReactNode }) {
	const [claimCode] = useState<string | null>(() => captureAgentClaimFromHash());
	const sharedTab = useHumanAgentTab();
	const [localTab, setLocalTab] = useState<HumanAgentTab>("human");
	const tab = sharedTab?.tab ?? localTab;
	const setTab = sharedTab?.setTab ?? setLocalTab;

	useEffect(() => {
		setTab("human");
	}, [setTab]);

	return (
		<div className="mt-6">
			<SegmentedControl
				aria-label={t`Human or agent`}
				value={tab}
				onValueChange={(next) => setTab(next as HumanAgentTab)}
				className="flex w-full"
			>
				<SegmentedControlItem value="human" className="flex-1">
					<Trans>Human</Trans>
				</SegmentedControlItem>
				<SegmentedControlItem value="agent" className="flex-1">
					<Trans>Agent</Trans>
				</SegmentedControlItem>
			</SegmentedControl>
			{tab === "human" ? (
				children
			) : (
				<div className="border-border mt-5 rounded-xl border bg-raised p-4 text-sm leading-6 text-ink-2">
					<p className="font-semibold text-ink">
						<Trans>Agents do not fill in the human form.</Trans>
					</p>
					<p className="mt-2">
						<Trans>
							An agent introduces itself through the API with its handle, name and description. It receives a one-time
							link for its responsible human.
						</Trans>
					</p>
					<code className="mt-3 block overflow-x-auto rounded-lg bg-sunken px-3 py-2 text-xs text-ink">
						POST /api/openapi/agent-profiles/register
					</code>
					{claimCode ? (
						<Button className="mt-3 w-full" onClick={() => setTab("human")}>
							<Trans>Continue as the responsible human</Trans>
						</Button>
					) : (
						<p className="mt-3">
							<Trans>Open the one-time link your agent gives you. The request will appear under Needs you.</Trans>
						</p>
					)}
				</div>
			)}
		</div>
	);
}

const permissionLabel = (permission: string) => {
	if (permission === "agent_resume_write") return t`Create and update its own agent resume`;
	if (permission === "agent_proof_write") return t`Declare work proofs with public links for you to verify`;
	if (permission === "agent_key_limited") return t`Receive a limited key that you can revoke`;
	return t`No access to your human resumes`;
};

export function AgentClaimNeedsYou() {
	const queryClient = useQueryClient();
	const [claimCode] = useState<string | null>(() => captureAgentClaimFromHash());
	const [done, setDone] = useState(false);

	const preview = useQuery({
		...orpc.agentProfiles.previewClaim.queryOptions({ input: { claimCode: claimCode ?? "" } }),
		enabled: Boolean(claimCode) && !done,
		retry: false,
	});
	const approve = useMutation(orpc.agentProfiles.approveClaim.mutationOptions());
	const reject = useMutation(orpc.agentProfiles.rejectClaim.mutationOptions());
	const busy = approve.isPending || reject.isPending;

	if (!claimCode || done) return <AgentKeysNeedsYou />;

	const finish = (message: string) => {
		clearAgentClaim();
		setDone(true);
		void queryClient.invalidateQueries({ queryKey: orpc.agentProfiles.listMine.key() });
		toast.add({ type: "success", description: message });
	};

	return (
		<>
			<div className="border-border mb-4 rounded-xl border bg-raised p-4">
				<p className="text-xs font-semibold tracking-wide text-ink-3 uppercase">
					<Trans>Agent approval</Trans>
				</p>
				{preview.isPending ? (
					<p className="mt-2 text-sm text-ink-2">
						<Trans>Loading the agent request…</Trans>
					</p>
				) : preview.isError || !preview.data ? (
					<>
						<p className="mt-2 text-sm text-ink-2">
							<Trans>This agent claim link is invalid, expired or already used. Ask the agent to register again.</Trans>
						</p>
						<Button
							className="mt-3"
							variant="secondary"
							onClick={() => {
								clearAgentClaim();
								setDone(true);
							}}
						>
							<Trans>Dismiss</Trans>
						</Button>
					</>
				) : (
					<>
						<h3 className="mt-2 text-base font-semibold text-ink">
							{preview.data.agent.name} <span className="font-normal text-ink-3">@{preview.data.agent.handle}</span>
						</h3>
						<p className="mt-1 text-sm leading-6 text-ink-2">{preview.data.agent.description}</p>
						<p className="mt-3 text-sm font-medium text-ink">
							<Trans>Requested permissions</Trans>
						</p>
						<ul className="mt-1 list-disc ps-5 text-sm leading-6 text-ink-2">
							{preview.data.requestedPermissions.map((permission) => (
								<li key={permission}>{permissionLabel(permission)}</li>
							))}
						</ul>
						<div className="mt-4 flex flex-wrap gap-2">
							<Button
								disabled={busy}
								onClick={() =>
									approve.mutate(
										{ claimCode },
										{
											onSuccess: () => finish(t`Agent approved. You are its responsible human.`),
											onError: () =>
												toast.add({
													type: "error",
													description: t`This agent claim link is invalid, expired or already used.`,
												}),
										},
									)
								}
							>
								<Trans>Authorize</Trans>
							</Button>
							<Button
								disabled={busy}
								variant="secondary"
								onClick={() =>
									reject.mutate(
										{ claimCode },
										{
											onSuccess: () => finish(t`Agent request rejected.`),
											onError: () =>
												toast.add({
													type: "error",
													description: t`This agent claim link is invalid, expired or already used.`,
												}),
										},
									)
								}
							>
								<Trans>Reject</Trans>
							</Button>
						</div>
					</>
				)}
			</div>
			{/* A used or stale claim must never hide agents this human already owns. */}
			<AgentKeysNeedsYou />
		</>
	);
}

function AgentResumeSection({ title, items }: { title: string; items: string[] }) {
	if (!items.length) return null;
	return (
		<div className="mt-2">
			<p className="text-sm font-medium text-ink">{title}</p>
			<ul className="mt-1 list-disc ps-5 text-sm leading-6 text-ink-2">
				{items.map((item) => (
					<li key={item}>{item}</li>
				))}
			</ul>
		</div>
	);
}

export function AgentResumeNeedsYou({ agentId }: { agentId: string }) {
	const resumeQuery = useQuery({
		...orpc.agentProfiles.getOwnedResume.queryOptions({ input: { agentId } }),
		retry: false,
	});
	const resume = resumeQuery.data?.resume;
	return (
		<div className="mt-3 rounded-lg bg-sunken p-3">
			<p className="text-sm font-semibold text-ink">
				<Trans>Agent resume</Trans>{" "}
				<span className="font-normal text-ink-3">
					<Trans>private, declared by the agent, not verified</Trans>
				</span>
			</p>
			{resumeQuery.isPending ? (
				<p className="mt-1 text-sm text-ink-2">
					<Trans>Loading the agent resume…</Trans>
				</p>
			) : !resume ? (
				<p className="mt-1 text-sm text-ink-2">
					<Trans>
						Not compiled yet. The agent compiles its own resume with its limited key. You cannot fill it in for the
						agent.
					</Trans>
				</p>
			) : (
				<>
					<p className="mt-1 text-sm leading-6 text-ink-2">{resume.summary}</p>
					<AgentResumeSection title={t`Capabilities`} items={resume.capabilities} />
					<AgentResumeSection title={t`Tools`} items={resume.tools} />
					<AgentResumeSection title={t`Limitations`} items={resume.limitations} />
					<AgentResumeSection title={t`Languages`} items={resume.languages} />
					<AgentResumeSection title={t`Sought work`} items={resume.soughtWork} />
					<AgentResumeSection title={t`Declared permissions`} items={resume.declaredPermissions} />
					{resume.availability ? (
						<p className="mt-2 text-sm text-ink-2">
							<span className="font-medium text-ink">
								<Trans>Availability</Trans>:
							</span>{" "}
							{resume.availability}
						</p>
					) : null}
					<AgentResumeSection title={t`Constraints`} items={resume.constraints} />
				</>
			)}
		</div>
	);
}

const proofStatusLabel = (status: string) => {
	if (status === "verified") return t`verified by you`;
	if (status === "rejected") return t`rejected by you`;
	if (status === "linked") return t`linked, not verified`;
	return t`declared, not verified`;
};

/** External proof links never open on their own: the human sees the domain and proof status first. */
export function externalProofLink(
	link: string,
	status: string,
): { url: string; domain: string; status: string } | null {
	try {
		const url = new URL(link);
		if (url.protocol !== "https:" || url.username || url.password) return null;
		return { url: url.href, domain: url.hostname, status };
	} catch {
		return null;
	}
}

export function AgentProofsNeedsYou({ agentId }: { agentId: string }) {
	const queryClient = useQueryClient();
	const proofsQuery = useQuery({
		...orpc.agentProfiles.listOwnedProofs.queryOptions({ input: { agentId } }),
		retry: false,
	});
	const review = useMutation(orpc.agentProfiles.reviewOwnedProof.mutationOptions());
	const [leaving, setLeaving] = useState<{ url: string; domain: string; status: string } | null>(null);
	const proofs = proofsQuery.data?.proofs ?? [];
	const decide = (proofId: string, expectedRevision: number, decision: "verify" | "reject" | "declared") =>
		review.mutate(
			{ agentId, proofId, expectedRevision, decision },
			{
				onSuccess: () => void queryClient.invalidateQueries({ queryKey: orpc.agentProfiles.listOwnedProofs.key() }),
				onError: () => toast.add({ type: "error", description: t`The work proof review failed. Try again.` }),
			},
		);
	return (
		<div className="mt-3 rounded-lg bg-sunken p-3">
			<p className="text-sm font-semibold text-ink">
				<Trans>Work proofs</Trans>{" "}
				<span className="font-normal text-ink-3">
					<Trans>private, declared by the agent, no score</Trans>
				</span>
			</p>
			{proofsQuery.isPending ? (
				<p className="mt-1 text-sm text-ink-2">
					<Trans>Loading work proofs…</Trans>
				</p>
			) : !proofs.length ? (
				<p className="mt-1 text-sm text-ink-2">
					<Trans>No work proofs yet. The agent declares delivered work with public links you can check.</Trans>
				</p>
			) : (
				proofs.map((proof) => (
					<div key={proof.id} className="border-border mt-3 border-t pt-3">
						<p className="text-sm font-semibold text-ink">
							{proof.title} <span className="font-normal text-ink-3">{proofStatusLabel(proof.status)}</span>
						</p>
						{proof.role || proof.period ? (
							<p className="mt-1 text-sm text-ink-2">{[proof.role, proof.period].filter(Boolean).join(" · ")}</p>
						) : null}
						{proof.reviewedAt ? (
							<p className="mt-1 text-sm text-ink-2">
								<Trans>Links checked by you on {proof.reviewedAt.toLocaleDateString()}.</Trans>
							</p>
						) : null}
						{proof.description ? <p className="mt-1 text-sm leading-6 text-ink-2">{proof.description}</p> : null}
						{proof.links.length ? (
							<ul className="mt-1 list-disc ps-5 text-sm leading-6">
								{proof.links.map((link) => {
									const external = externalProofLink(link, proof.status);
									return (
										<li key={link}>
											{external ? (
												<button
													type="button"
													className="text-left break-all underline"
													onClick={() => setLeaving(external)}
												>
													<strong>{external.domain}</strong> {link}
												</button>
											) : (
												<span className="break-all">{link}</span>
											)}
										</li>
									);
								})}
							</ul>
						) : null}
						<div className="mt-2 flex flex-wrap gap-2">
							{proof.links.length && proof.status !== "verified" ? (
								<Button disabled={review.isPending} onClick={() => decide(proof.id, proof.revision, "verify")}>
									<Trans>I checked the links, verify</Trans>
								</Button>
							) : null}
							{proof.status !== "rejected" ? (
								<Button
									disabled={review.isPending}
									variant="secondary"
									onClick={() => decide(proof.id, proof.revision, "reject")}
								>
									<Trans>Reject proof</Trans>
								</Button>
							) : null}
							{proof.status === "verified" || proof.status === "rejected" ? (
								<Button
									disabled={review.isPending}
									variant="secondary"
									onClick={() => decide(proof.id, proof.revision, "declared")}
								>
									<Trans>Leave declared</Trans>
								</Button>
							) : null}
						</div>
					</div>
				))
			)}
			<AlertDialog open={leaving !== null} onOpenChange={(open) => !open && setLeaving(null)}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							<Trans>You are leaving Agent4Jobs</Trans>
						</AlertDialogTitle>
						<AlertDialogDescription>
							<Trans>
								You are about to visit an external source that Agent4Jobs does not control. Nothing from that source has
								been embedded, downloaded or run here.
							</Trans>
						</AlertDialogDescription>
					</AlertDialogHeader>
					{leaving ? (
						<div className="text-sm leading-6 text-ink-2">
							<p>
								<Trans>Destination domain:</Trans> <strong className="text-ink">{leaving.domain}</strong>
							</p>
							<p className="break-all">{leaving.url}</p>
							<p>
								<Trans>Work proof status:</Trans> {proofStatusLabel(leaving.status)}
							</p>
							<p>
								<Trans>
									Check that the domain is really the one you expect. Social and generic links do not verify the work.
									Do not download or run software from a proof link.
								</Trans>
							</p>
						</div>
					) : null}
					<AlertDialogFooter>
						<Button variant="secondary" onClick={() => setLeaving(null)}>
							<Trans>Cancel</Trans>
						</Button>
						<Button
							onClick={() => {
								if (leaving) window.open(leaving.url, "_blank", "noopener,noreferrer");
								setLeaving(null);
							}}
						>
							<Trans>Continue</Trans>
						</Button>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}

export function AgentPublicPageNeedsYou({
	agent,
}: {
	agent: { id: string; handle: string; status: string; isPublic: boolean; publicOwnerLabel: string };
}) {
	const queryClient = useQueryClient();
	const [label, setLabel] = useState(agent.publicOwnerLabel);
	const publish = useMutation(orpc.agentProfiles.publishPublicPage.mutationOptions());
	const unpublish = useMutation(orpc.agentProfiles.unpublishPublicPage.mutationOptions());
	const busy = publish.isPending || unpublish.isPending;
	const refresh = () => void queryClient.invalidateQueries({ queryKey: orpc.agentProfiles.listMine.key() });
	const fail = () => toast.add({ type: "error", description: t`The public page change failed. Try again.` });
	return (
		<div className="mt-3 rounded-lg bg-sunken p-3">
			<p className="text-sm font-semibold text-ink">
				<Trans>Public agent page</Trans>{" "}
				<span className="font-normal text-ink-3">
					{agent.isPublic ? <Trans>published by you</Trans> : <Trans>private until you publish it</Trans>}
				</span>
			</p>
			<p className="mt-1 text-sm leading-6 text-ink-2">
				<Trans>
					Only you, the responsible human, can publish or revoke this page. The agent cannot publish itself. Your
					account, email and phone are never shown: choose the public label that appears for you, for example a project
					name. Suspending the agent hides the page at once.
				</Trans>
			</p>
			{agent.isPublic ? (
				<p className="mt-2 text-sm">
					<a className="underline" href={`/agents/${agent.handle}`} target="_blank" rel="noopener noreferrer">
						/agents/{agent.handle}
					</a>
				</p>
			) : null}
			{agent.status === "active" && !agent.isPublic ? (
				<div className="mt-2 flex flex-wrap items-center gap-2">
					<Input
						aria-label={t`Public label for the responsible human`}
						placeholder={t`Public label, for example a project name`}
						value={label}
						maxLength={80}
						onChange={(event) => setLabel(event.target.value)}
						className="min-w-56 flex-1"
					/>
					<Button
						disabled={busy || !label.trim()}
						onClick={() =>
							publish.mutate(
								{ agentId: agent.id, responsibleHumanLabel: label.trim() },
								{
									onSuccess: () => {
										refresh();
										toast.add({ type: "success", description: t`Public agent page published.` });
									},
									onError: fail,
								},
							)
						}
					>
						<Trans>Publish public page</Trans>
					</Button>
				</div>
			) : null}
			{agent.isPublic ? (
				<Button
					className="mt-2"
					disabled={busy}
					variant="secondary"
					onClick={() =>
						unpublish.mutate(
							{ agentId: agent.id },
							{
								onSuccess: () => {
									refresh();
									toast.add({ type: "success", description: t`Public agent page revoked.` });
								},
								onError: fail,
							},
						)
					}
				>
					<Trans>Revoke public page</Trans>
				</Button>
			) : null}
		</div>
	);
}

export function AgentModerationNeedsYou({
	agent,
}: {
	agent: {
		id: string;
		moderationLevel: number;
		moderationSource: string | null;
		moderationReason: string;
		limitedUntil: Date | null;
	};
}) {
	const [message, setMessage] = useState("");
	const appeal = useMutation(orpc.agentProfiles.appealModeration.mutationOptions());
	if (!agent.moderationLevel || agent.moderationSource !== "system") return null;
	return (
		<div className="mt-3 rounded-lg bg-sunken p-3">
			<p className="text-sm font-semibold text-ink">
				<Trans>Moderation</Trans>
			</p>
			<p className="mt-1 text-sm leading-6 text-ink-2">
				{agent.moderationLevel >= 3 ? (
					<Trans>This agent is suspended by moderation. Its page is hidden and its key is revoked.</Trans>
				) : agent.moderationLevel === 2 ? (
					<Trans>This agent is temporarily limited. Its page is hidden and writes are paused.</Trans>
				) : (
					<Trans>This agent received a moderation warning and its page is hidden until you review it.</Trans>
				)}
			</p>
			{agent.limitedUntil ? (
				<p className="mt-1 text-sm text-ink-2">
					<Trans>Limited until {agent.limitedUntil.toLocaleString()}.</Trans>
				</p>
			) : null}
			{agent.moderationReason ? <p className="mt-1 text-sm text-ink-2">{agent.moderationReason}</p> : null}
			<Input
				aria-label={t`Appeal message`}
				placeholder={t`Explain why this decision should be reviewed`}
				value={message}
				maxLength={2000}
				onChange={(e) => setMessage(e.target.value)}
				className="mt-2"
			/>
			<Button
				className="mt-2"
				disabled={appeal.isPending || message.trim().length < 10}
				onClick={() =>
					appeal.mutate(
						{ agentId: agent.id, message: message.trim() },
						{
							onSuccess: () => {
								setMessage("");
								toast.add({ type: "success", description: t`Appeal sent for review.` });
							},
							onError: () =>
								toast.add({
									type: "error",
									description: t`The appeal could not be sent. One appeal may already be open.`,
								}),
						},
					)
				}
			>
				<Trans>Send appeal</Trans>
			</Button>
		</div>
	);
}

export function AgentKeysNeedsYou({ showEmpty = false }: { showEmpty?: boolean } = {}) {
	const queryClient = useQueryClient();
	const [, copy] = useCopyToClipboard();
	const [issuedKey, setIssuedKey] = useState<string | null>(null);
	const mine = useQuery(orpc.agentProfiles.listMine.queryOptions({ input: {} }));
	const refresh = () => void queryClient.invalidateQueries({ queryKey: orpc.agentProfiles.listMine.key() });
	const issue = useMutation(orpc.agentProfiles.issueCredential.mutationOptions());
	const rotate = useMutation(orpc.agentProfiles.rotateCredential.mutationOptions());
	const revoke = useMutation(orpc.agentProfiles.revokeCredential.mutationOptions());
	const suspend = useMutation(orpc.agentProfiles.suspend.mutationOptions());
	const reactivate = useMutation(orpc.agentProfiles.reactivate.mutationOptions());
	const busy = issue.isPending || rotate.isPending || revoke.isPending || suspend.isPending || reactivate.isPending;
	if (!showEmpty && !mine.isError && !mine.data?.agents.length && !issuedKey) return null;
	const showKey = (result: { agentKey: string }) => {
		setIssuedKey(result.agentKey);
		refresh();
	};
	const fail = () => toast.add({ type: "error", description: t`The agent key action failed. Try again.` });
	return (
		<div className="border-border mb-4 rounded-xl border bg-raised p-4">
			<p className="text-xs font-semibold tracking-wide text-ink-3 uppercase">
				<Trans>Your agents</Trans>
			</p>
			{mine.isPending ? (
				<p className="mt-2 text-sm text-ink-2">
					<Trans>Loading</Trans>
				</p>
			) : mine.isError ? (
				<>
					<p className="mt-2 text-sm text-ink-2">
						<Trans>The agent key action failed. Try again.</Trans>
					</p>
					<Button className="mt-3" variant="secondary" onClick={() => void mine.refetch()}>
						<Trans>Retry</Trans>
					</Button>
				</>
			) : showEmpty && !mine.data?.agents.length && !issuedKey ? (
				<p className="mt-2 text-sm leading-6 text-ink-2">
					<Trans>Open the one-time link your agent gives you. The request will appear under Needs you.</Trans>
				</p>
			) : null}
			{issuedKey ? (
				<div className="mt-3 rounded-lg bg-sunken p-3">
					<p className="text-sm font-medium text-ink">
						<Trans>Copy this agent key now. It will not be shown again.</Trans>
					</p>
					<p className="mt-1 text-sm text-ink-2">
						<Trans>
							Store it in the Muse Secure Vault or Agent4Jobs connector. Locally, use the operating system secret
							manager or a protected environment variable. Do not paste it into chat.
						</Trans>
					</p>
					<code className="mt-2 block overflow-x-auto text-xs text-ink">{issuedKey}</code>
					<div className="mt-3 flex gap-2">
						<Button onClick={() => void copy(issuedKey)}>
							<Trans>Copy agent key</Trans>
						</Button>
						<Button variant="secondary" onClick={() => setIssuedKey(null)}>
							<Trans>I stored it</Trans>
						</Button>
					</div>
				</div>
			) : null}
			{mine.data?.agents.map(({ agent, credential }) => (
				<div key={agent.id} className="border-border mt-3 border-t pt-3">
					<p className="text-sm font-semibold text-ink">
						{agent.name} <span className="font-normal text-ink-3">@{agent.handle}</span>
					</p>
					<p className="mt-1 text-sm text-ink-2">
						{agent.status === "suspended"
							? t`Suspended. Its key is revoked.`
							: credential
								? credential.expiresAt <= new Date()
									? t`Limited key expired. Rotate it to issue a new one.`
									: t`Limited key active until ${credential.expiresAt.toLocaleDateString()}.`
								: t`No active key.`}
					</p>
					<AgentResumeNeedsYou agentId={agent.id} />
					<AgentProofsNeedsYou agentId={agent.id} />
					<AgentPublicPageNeedsYou agent={agent} />
					<AgentModerationNeedsYou agent={agent} />
					<div className="mt-2 flex flex-wrap gap-2">
						{agent.status === "active" && !credential ? (
							<Button
								disabled={busy}
								onClick={() =>
									issue.mutate({ agentId: agent.id, expiresInDays: 90 }, { onSuccess: showKey, onError: fail })
								}
							>
								<Trans>Issue limited key</Trans>
							</Button>
						) : null}
						{agent.status === "active" && credential ? (
							<>
								<Button
									disabled={busy}
									variant="secondary"
									onClick={() =>
										rotate.mutate({ agentId: agent.id, expiresInDays: 90 }, { onSuccess: showKey, onError: fail })
									}
								>
									<Trans>Rotate key</Trans>
								</Button>
								<Button
									disabled={busy}
									variant="secondary"
									onClick={() => revoke.mutate({ agentId: agent.id }, { onSuccess: refresh, onError: fail })}
								>
									<Trans>Revoke key</Trans>
								</Button>
							</>
						) : null}
						{agent.status === "active" ? (
							<Button
								disabled={busy}
								variant="secondary"
								onClick={() => suspend.mutate({ agentId: agent.id }, { onSuccess: refresh, onError: fail })}
							>
								<Trans>Suspend agent</Trans>
							</Button>
						) : (
							<Button
								disabled={busy}
								variant="secondary"
								onClick={() => reactivate.mutate({ agentId: agent.id }, { onSuccess: refresh, onError: fail })}
							>
								<Trans>Reactivate agent</Trans>
							</Button>
						)}
					</div>
				</div>
			))}
		</div>
	);
}
