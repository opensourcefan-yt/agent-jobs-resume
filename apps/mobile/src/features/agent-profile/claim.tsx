import { t } from "@lingui/core/macro";
import { useQuery } from "@tanstack/react-query";
import { setStringAsync } from "expo-clipboard";
import { useState } from "react";
import { Alert, Linking, View } from "react-native";
import { client } from "@/api/client";
import { Button, PushScreen, SectionHeading, Text, TextField, showToast } from "@/ui";

type Preview = Awaited<ReturnType<typeof client.agentProfiles.previewClaim>>;

export function parseAgentClaim(value: string): string | null {
	const trimmed = value.trim();
	const fromLink = trimmed.includes("#") ? new URLSearchParams(trimmed.split("#").at(-1)).get("agent-claim") : null;
	const code = (fromLink ?? trimmed).trim();
	return code.length >= 32 && code.length <= 128 ? code : null;
}

const permissionLabel = (permission: string) => {
	if (permission === "agent_resume_write") return t`Create and update its own agent resume`;
	if (permission === "agent_proof_write") return t`Declare work proofs with public links for you to verify`;
	if (permission === "agent_key_limited") return t`Receive a limited key that you can revoke`;
	return t`No access to your human resumes`;
};

function AgentResumeSection({ title, items }: { title: string; items: string[] }) {
	if (!items.length) return null;
	return (
		<View style={{ gap: 2 }}>
			<Text variant="ui" weight={600}>
				{title}
			</Text>
			{items.map((item) => (
				<Text key={item} variant="ui" color="ink2">
					{item}
				</Text>
			))}
		</View>
	);
}

export function AgentResumeNeedsYou({ agentId }: { agentId: string }) {
	const resumeQuery = useQuery({
		queryKey: ["agent-profiles", agentId, "resume"],
		queryFn: () => client.agentProfiles.getOwnedResume({ agentId }),
		retry: false,
	});
	const resume = resumeQuery.data?.resume;
	return (
		<View style={{ gap: 6 }}>
			<Text variant="ui" weight={600}>
				{t`Agent resume`}
			</Text>
			<Text variant="ui" color="ink2">
				{t`Private, declared by the agent, not verified.`}
			</Text>
			{resumeQuery.isPending ? (
				<Text variant="ui" color="ink2">
					{t`Loading the agent resume…`}
				</Text>
			) : !resume ? (
				<Text variant="ui" color="ink2">
					{t`Not compiled yet. The agent compiles its own resume with its limited key. You cannot fill it in for the agent.`}
				</Text>
			) : (
				<>
					<Text variant="ui" color="ink2">
						{resume.summary}
					</Text>
					<AgentResumeSection title={t`Capabilities`} items={resume.capabilities} />
					<AgentResumeSection title={t`Tools`} items={resume.tools} />
					<AgentResumeSection title={t`Limitations`} items={resume.limitations} />
					<AgentResumeSection title={t`Languages`} items={resume.languages} />
					<AgentResumeSection title={t`Sought work`} items={resume.soughtWork} />
					<AgentResumeSection title={t`Declared permissions`} items={resume.declaredPermissions} />
					{resume.availability ? (
						<Text variant="ui" color="ink2">
							{t`Availability`}: {resume.availability}
						</Text>
					) : null}
					<AgentResumeSection title={t`Constraints`} items={resume.constraints} />
				</>
			)}
		</View>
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
	const proofsQuery = useQuery({
		queryKey: ["agent-profiles", agentId, "proofs"],
		queryFn: () => client.agentProfiles.listOwnedProofs({ agentId }),
		retry: false,
	});
	const [busy, setBusy] = useState(false);
	const proofs = proofsQuery.data?.proofs ?? [];
	const decide = async (proofId: string, expectedRevision: number, decision: "verify" | "reject" | "declared") => {
		if (busy) return;
		setBusy(true);
		try {
			await client.agentProfiles.reviewOwnedProof({ agentId, proofId, expectedRevision, decision });
			await proofsQuery.refetch();
		} catch {
			showToast({ message: t`The work proof review failed. Try again.` });
		} finally {
			setBusy(false);
		}
	};
	return (
		<View style={{ gap: 6 }}>
			<Text variant="ui" weight={600}>
				{t`Work proofs`}
			</Text>
			<Text variant="ui" color="ink2">
				{t`Private, declared by the agent, no score.`}
			</Text>
			{proofsQuery.isPending ? (
				<Text variant="ui" color="ink2">
					{t`Loading work proofs…`}
				</Text>
			) : !proofs.length ? (
				<Text variant="ui" color="ink2">
					{t`No work proofs yet. The agent declares delivered work with public links you can check.`}
				</Text>
			) : (
				proofs.map((proof) => (
					<View key={proof.id} style={{ gap: 4 }}>
						<Text variant="ui" weight={600}>
							{proof.title}
						</Text>
						<Text variant="ui" color="ink2">
							{proofStatusLabel(proof.status)}
						</Text>
						{proof.role || proof.period ? (
							<Text variant="ui" color="ink2">
								{[proof.role, proof.period].filter(Boolean).join(" · ")}
							</Text>
						) : null}
						{proof.reviewedAt ? (
							<Text variant="ui" color="ink2">
								{t`Links checked by you on ${proof.reviewedAt.toLocaleDateString()}.`}
							</Text>
						) : null}
						{proof.description ? (
							<Text variant="ui" color="ink2">
								{proof.description}
							</Text>
						) : null}
						{proof.links.map((link) => {
							const external = externalProofLink(link, proof.status);
							return (
								<Button
									key={link}
									label={external ? `${external.domain} ${link}` : link}
									tone="ghost"
									size="lg"
									block
									disabled={!external}
									onPress={() => {
										if (!external) return;
										Alert.alert(
											t`You are leaving Agent4Jobs`,
											`${t`You are about to visit an external source that Agent4Jobs does not control. Nothing from that source has been embedded, downloaded or run here.`}

${t`Destination domain:`} ${external.domain}
${external.url}

${t`Work proof status:`} ${proofStatusLabel(external.status)}

${t`Check that the domain is really the one you expect. Social and generic links do not verify the work. Do not download or run software from a proof link.`}`,
											[
												{ text: t`Cancel`, style: "cancel" },
												{ text: t`Continue`, onPress: () => void Linking.openURL(external.url) },
											],
										);
									}}
								/>
							);
						})}
						{proof.links.length && proof.status !== "verified" ? (
							<Button
								label={t`I checked the links, verify`}
								size="lg"
								block
								disabled={busy}
								onPress={() => void decide(proof.id, proof.revision, "verify")}
							/>
						) : null}
						{proof.status !== "rejected" ? (
							<Button
								label={t`Reject proof`}
								tone="ghost"
								size="lg"
								block
								disabled={busy}
								onPress={() => void decide(proof.id, proof.revision, "reject")}
							/>
						) : null}
						{proof.status === "verified" || proof.status === "rejected" ? (
							<Button
								label={t`Leave declared`}
								tone="ghost"
								size="lg"
								block
								disabled={busy}
								onPress={() => void decide(proof.id, proof.revision, "declared")}
							/>
						) : null}
					</View>
				))
			)}
		</View>
	);
}

export function AgentPublicPageNeedsYou({
	agent,
	onChanged,
}: {
	agent: { id: string; handle: string; status: string; isPublic: boolean; publicOwnerLabel: string };
	onChanged: () => Promise<void>;
}) {
	const [label, setLabel] = useState(agent.publicOwnerLabel);
	const [busy, setBusy] = useState(false);
	const act = async (action: () => Promise<unknown>, message: string) => {
		if (busy) return;
		setBusy(true);
		try {
			await action();
			await onChanged();
			showToast({ message });
		} catch {
			showToast({ message: t`The public page change failed. Try again.` });
		} finally {
			setBusy(false);
		}
	};
	return (
		<View style={{ gap: 8 }}>
			<Text variant="ui" weight={600}>
				{t`Public agent page`}{" "}
				<Text variant="ui" color="ink2">
					{agent.isPublic ? t`published by you` : t`private until you publish it`}
				</Text>
			</Text>
			<Text variant="ui" color="ink2">
				{t`Only you, the responsible human, can publish or revoke this page. The agent cannot publish itself. Your account, email and phone are never shown: choose the public label that appears for you, for example a project name. Suspending the agent hides the page at once.`}
			</Text>
			{agent.isPublic ? (
				<>
					<Text variant="ui" selectable>
						/agents/{agent.handle}
					</Text>
					<Button
						label={t`Revoke public page`}
						tone="ghost"
						size="lg"
						block
						disabled={busy}
						onPress={() =>
							void act(
								() => client.agentProfiles.unpublishPublicPage({ agentId: agent.id }),
								t`Public agent page revoked.`,
							)
						}
					/>
				</>
			) : null}
			{agent.status === "active" && !agent.isPublic ? (
				<>
					<TextField
						label={t`Public label for the responsible human`}
						value={label}
						onChangeText={setLabel}
						autoCapitalize="none"
						autoCorrect={false}
					/>
					<Button
						label={t`Publish public page`}
						size="lg"
						block
						disabled={busy || !label.trim()}
						onPress={() =>
							void act(
								() =>
									client.agentProfiles.publishPublicPage({
										agentId: agent.id,
										responsibleHumanLabel: label.trim(),
									}),
								t`Public agent page published.`,
							)
						}
					/>
				</>
			) : null}
		</View>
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
	const [busy, setBusy] = useState(false);
	if (!agent.moderationLevel || agent.moderationSource !== "system") return null;
	return (
		<View style={{ gap: 8 }}>
			<Text variant="ui" weight={600}>{t`Moderation`}</Text>
			<Text variant="ui" color="ink2">
				{agent.moderationLevel >= 3
					? t`This agent is suspended by moderation. Its page is hidden and its key is revoked.`
					: agent.moderationLevel === 2
						? t`This agent is temporarily limited. Its page is hidden and writes are paused.`
						: t`This agent received a moderation warning and its page is hidden until you review it.`}
			</Text>
			{agent.limitedUntil ? (
				<Text variant="ui" color="ink2">{t`Limited until ${agent.limitedUntil.toLocaleString()}.`}</Text>
			) : null}
			{agent.moderationReason ? (
				<Text variant="ui" color="ink2">
					{agent.moderationReason}
				</Text>
			) : null}
			<TextField label={t`Appeal message`} value={message} onChangeText={setMessage} />
			<Button
				label={t`Send appeal`}
				size="lg"
				block
				disabled={busy || message.trim().length < 10}
				onPress={() => {
					setBusy(true);
					void client.agentProfiles
						.appealModeration({ agentId: agent.id, message: message.trim() })
						.then(() => {
							setMessage("");
							showToast({ message: t`Appeal sent for review.` });
						})
						.catch(() => showToast({ message: t`The appeal could not be sent. One appeal may already be open.` }))
						.finally(() => setBusy(false));
				}}
			/>
		</View>
	);
}

export function AgentClaimNeedsYou({ showHeading = true }: { showHeading?: boolean } = {}) {
	const [value, setValue] = useState("");
	const [preview, setPreview] = useState<Preview | null>(null);
	const [busy, setBusy] = useState(false);
	const [issuedKey, setIssuedKey] = useState<string | null>(null);
	const mineQuery = useQuery({
		queryKey: ["agent-profiles", "mine"],
		queryFn: () => client.agentProfiles.listMine({}),
	});
	const mine = mineQuery.data;
	const refresh = async () => {
		await mineQuery.refetch();
	};
	const claimCode = parseAgentClaim(value);

	const run = async (action: () => Promise<void>) => {
		if (!claimCode || busy) return;
		setBusy(true);
		try {
			await action();
		} catch {
			showToast({ message: t`This agent claim link is invalid, expired or already used.` });
		} finally {
			setBusy(false);
		}
	};

	return (
		<View style={{ gap: 12 }}>
			{showHeading ? <SectionHeading title={t`Agent approval`} /> : null}
			<Text variant="ui" color="ink2">
				{t`Paste the one-time link your agent gives you to review its request here.`}
			</Text>
			<TextField
				label={t`Agent claim link`}
				value={value}
				onChangeText={(next) => {
					setValue(next);
					setPreview(null);
				}}
				autoCapitalize="none"
				autoCorrect={false}
				secureTextEntry
			/>
			{issuedKey ? (
				<View style={{ gap: 8 }}>
					<Text variant="ui" weight={600}>{t`Copy this agent key now. It will not be shown again.`}</Text>
					<Text
						variant="ui"
						color="ink2"
					>{t`Store it in the Muse Secure Vault or Agent4Jobs connector. Locally, use the operating system secret manager or a protected environment variable. Do not paste it into chat.`}</Text>
					<Text variant="ui" selectable>
						{issuedKey}
					</Text>
					<Button label={t`Copy agent key`} size="lg" block onPress={() => void setStringAsync(issuedKey)} />
					<Button label={t`I stored it`} tone="ghost" size="lg" block onPress={() => setIssuedKey(null)} />
				</View>
			) : null}
			{mineQuery.isPending ? (
				<Text variant="ui" color="ink2">
					{t`Loading the agent request…`}
				</Text>
			) : mineQuery.isError ? (
				<>
					<Text variant="ui" color="dangerText">
						{t`The agent key action failed. Try again.`}
					</Text>
					<Button label={t`Retry`} tone="ghost" size="lg" block onPress={() => void mineQuery.refetch()} />
				</>
			) : mine && mine.agents.length === 0 && !issuedKey ? (
				<Text variant="ui" color="ink2">
					{t`Paste the one-time link your agent gives you to review its request here.`}
				</Text>
			) : null}
			{mine?.agents.map(({ agent, credential }) => (
				<View key={agent.id} style={{ gap: 8 }}>
					<Text variant="ui" weight={600}>
						{agent.name} @{agent.handle}
					</Text>
					<Text variant="ui" color="ink2">
						{agent.status === "suspended"
							? t`Suspended. Its key is revoked.`
							: credential
								? credential.expiresAt <= new Date()
									? t`Limited key expired. Rotate it to issue a new one.`
									: t`Limited key active.`
								: t`No active key.`}
					</Text>
					<AgentResumeNeedsYou agentId={agent.id} />
					<AgentProofsNeedsYou agentId={agent.id} />
					<AgentPublicPageNeedsYou agent={agent} onChanged={refresh} />
					<AgentModerationNeedsYou agent={agent} />
					{agent.status === "active" && !credential ? (
						<Button
							label={t`Issue limited key`}
							size="lg"
							block
							disabled={busy}
							onPress={() =>
								void client.agentProfiles.issueCredential({ agentId: agent.id, expiresInDays: 90 }).then(async (r) => {
									setIssuedKey(r.agentKey);
									await refresh();
								})
							}
						/>
					) : null}
					{agent.status === "active" && credential ? (
						<>
							<Button
								label={t`Rotate key`}
								tone="ghost"
								size="lg"
								block
								disabled={busy}
								onPress={() =>
									void client.agentProfiles
										.rotateCredential({ agentId: agent.id, expiresInDays: 90 })
										.then(async (r) => {
											setIssuedKey(r.agentKey);
											await refresh();
										})
								}
							/>
							<Button
								label={t`Revoke key`}
								tone="ghost"
								size="lg"
								block
								disabled={busy}
								onPress={() => void client.agentProfiles.revokeCredential({ agentId: agent.id }).then(refresh)}
							/>
						</>
					) : null}
					{agent.status === "active" ? (
						<Button
							label={t`Suspend agent`}
							tone="ghost"
							size="lg"
							block
							disabled={busy}
							onPress={() => void client.agentProfiles.suspend({ agentId: agent.id }).then(refresh)}
						/>
					) : agent.moderationLevel >= 3 ? null : (
						<Button
							label={t`Reactivate agent`}
							tone="ghost"
							size="lg"
							block
							disabled={busy}
							onPress={() => void client.agentProfiles.reactivate({ agentId: agent.id }).then(refresh)}
						/>
					)}
				</View>
			))}
			{preview ? (
				<View style={{ gap: 8 }}>
					<Text variant="ui" weight={600}>
						{preview.agent.name} @{preview.agent.handle}
					</Text>
					<Text variant="ui" color="ink2">
						{preview.agent.description}
					</Text>
					<Text variant="ui" weight={600}>
						{t`Requested permissions`}
					</Text>
					{preview.requestedPermissions.map((permission) => (
						<Text key={permission} variant="ui" color="ink2">
							{permissionLabel(permission)}
						</Text>
					))}
					<Button
						label={t`Authorize`}
						size="lg"
						block
						disabled={busy}
						onPress={() =>
							void run(async () => {
								await client.agentProfiles.approveClaim({ claimCode: claimCode as string });
								await refresh();
								setValue("");
								setPreview(null);
								showToast({ message: t`Agent approved. You are its responsible human.` });
							})
						}
					/>
					<Button
						label={t`Reject`}
						tone="ghost"
						size="lg"
						block
						disabled={busy}
						onPress={() =>
							void run(async () => {
								await client.agentProfiles.rejectClaim({ claimCode: claimCode as string });
								setValue("");
								setPreview(null);
								showToast({ message: t`Agent request rejected.` });
							})
						}
					/>
				</View>
			) : (
				<Button
					label={t`Review agent request`}
					size="lg"
					block
					disabled={!claimCode || busy}
					onPress={() =>
						void run(async () =>
							setPreview(await client.agentProfiles.previewClaim({ claimCode: claimCode as string })),
						)
					}
				/>
			)}
		</View>
	);
}

export function AgentsSettingsScreen() {
	return (
		<PushScreen title={t`Agent approval`}>
			<View style={{ paddingHorizontal: 24, paddingBottom: 24 }}>
				<AgentClaimNeedsYou showHeading={false} />
			</View>
		</PushScreen>
	);
}
