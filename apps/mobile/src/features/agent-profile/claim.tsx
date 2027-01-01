import { t } from "@lingui/core/macro";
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

export function AgentClaimNeedsYou() {
	const [value, setValue] = useState("");
	const [preview, setPreview] = useState<Preview | null>(null);
	const [busy, setBusy] = useState(false);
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
