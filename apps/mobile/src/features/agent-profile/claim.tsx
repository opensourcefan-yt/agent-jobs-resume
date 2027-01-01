import { t } from "@lingui/core/macro";
import { useQuery } from "@tanstack/react-query";
import { setStringAsync } from "expo-clipboard";
import { useState } from "react";
import { View } from "react-native";
import { client } from "@/api/client";
import { Button, SectionHeading, Text, TextField, showToast } from "@/ui";

type Preview = Awaited<ReturnType<typeof client.agentProfiles.previewClaim>>;

export function parseAgentClaim(value: string): string | null {
	const trimmed = value.trim();
	const fromLink = trimmed.includes("#") ? new URLSearchParams(trimmed.split("#").at(-1)).get("agent-claim") : null;
	const code = (fromLink ?? trimmed).trim();
	return code.length >= 32 && code.length <= 128 ? code : null;
}

const permissionLabel = (permission: string) => {
	if (permission === "agent_resume_write") return t`Create and update its own agent resume`;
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

export function AgentClaimNeedsYou() {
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
			<SectionHeading title={t`Agent approval`} />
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
					) : (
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
