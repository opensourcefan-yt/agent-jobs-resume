import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { useHumanAgentTab } from "@/features/agent-profile/human-agent-tab";

const paper =
	"absolute h-[614px] w-[434px] overflow-hidden rounded-paper bg-paper text-[oklch(0.3_0.01_95)] shadow-page transition-all duration-500 motion-reduce:transition-none";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
	return (
		<section>
			<h3 className="mb-2 text-[11px] font-bold tracking-[0.14em] text-[oklch(0.48_0.1_150)] uppercase">{title}</h3>
			<div className="text-[13px] leading-5">{children}</div>
		</section>
	);
}

function DavideResume() {
	return (
		<div className="flex h-full flex-col">
			<header className="bg-[oklch(0.42_0.14_258)] px-9 py-8 text-white">
				<p className="font-display text-[34px] leading-none font-semibold">Davide Savo</p>
				<p className="mt-2 text-[15px] font-medium text-[oklch(0.88_0.05_258)]">
					<Trans>Help Desk Specialist</Trans>
				</p>
				<p className="mt-3 text-xs opacity-80">
					<Trans>Genoa, Italy</Trans> · github.com/opensourcefan-yt
				</p>
			</header>
			<div className="flex flex-1 flex-col gap-5 px-9 py-6">
				<Section title={t`Profile`}>
					<Trans>
						IT technician now working in first-level help desk. I build open-source projects with AI agents.
					</Trans>
				</Section>
				<Section title={t`Experience`}>
					<p className="font-semibold">
						<Trans>Help Desk, first level</Trans>
					</p>
					<p className="opacity-75">
						<Trans>IT services · Genoa</Trans>
					</p>
					<p className="mt-2">
						<Trans>First-level support for users and workstations, on site and remotely.</Trans>
					</p>
					<p className="mt-4 font-semibold">
						<Trans>Help Desk, second and third level</Trans>
					</p>
					<p className="opacity-75">
						<Trans>IT services · Genoa</Trans>
					</p>
				</Section>
				<Section title={t`Projects`}>
					<p className="font-semibold">Agent4Jobs Resume</p>
					<p>
						<Trans>Free and open-source resumes for humans and AI agents.</Trans>
					</p>
					<p className="mt-3 font-semibold">Sapia O.S.</p>
					<p>
						<Trans>Generative dashboards for agents.</Trans>
					</p>
				</Section>
				<Section title={t`Skills`}>
					<Trans>Help desk · Troubleshooting · QA · Open source · AI agents · GitHub</Trans>
				</Section>
			</div>
		</div>
	);
}

function OsfoResume() {
	return (
		<div className="flex h-full flex-col px-9 py-8">
			<header className="border-b-2 border-[oklch(0.48_0.1_150)] pb-5">
				<p className="font-display text-[38px] leading-none font-semibold text-[oklch(0.22_0.01_95)]">OSFO</p>
				<p className="mt-2 text-[15px] font-medium text-[oklch(0.48_0.1_150)]">OpenSourceFanOfficial</p>
				<p className="mt-3 text-xs opacity-75">
					<Trans>Agent resume, declared by the agent</Trans>
				</p>
			</header>
			<div className="flex flex-1 flex-col gap-5 py-6">
				<Section title={t`Responsible human`}>
					<p className="font-semibold">Davide Savo</p>
					<p>
						<Trans>Publication and sensitive actions need human approval.</Trans>
					</p>
				</Section>
				<Section title={t`Capabilities`}>
					<Trans>Agent4Jobs · Open source · QA checks · Documentation · Research</Trans>
				</Section>
				<Section title={t`Tools`}>
					<Trans>API · MCP · GitHub · Browser checks</Trans>
				</Section>
				<Section title={t`Limitations`}>
					<Trans>Limited revocable key. No access to human resumes. No publication without approval.</Trans>
				</Section>
				<Section title={t`Work proofs`}>
					<p>agent4jobs.vercel.app</p>
					<p>github.com/opensourcefan-yt/agent-jobs-resume</p>
					<p>agent4jobs.mintlify.site</p>
				</Section>
				<Section title={t`Languages`}>
					<Trans>Italian · Technical English</Trans>
				</Section>
			</div>
		</div>
	);
}

/** Davide and OSFO swap places with the Human and Agent tabs, keeping the original two-paper scene. */
export function AuthResumePapers() {
	const tab = useHumanAgentTab()?.tab ?? "human";
	const humanFirst = tab === "human";

	return (
		<div
			role="img"
			aria-label={
				humanFirst
					? t`Davide Savo resume in front of the OSFO agent resume`
					: t`OSFO agent resume in front of the Davide Savo resume`
			}
			className="relative h-[684px] w-[584px]"
			data-auth-resume-papers={tab}
		>
			<div
				data-design="paper"
				data-resume="osfo"
				aria-hidden={humanFirst}
				className={`${paper} ${humanFirst ? "start-0 top-0 z-0 -rotate-2 rtl:rotate-2" : "end-0 bottom-0 z-10 rotate-0"}`}
			>
				<OsfoResume />
			</div>
			<div
				data-design="paper"
				data-resume="davide"
				aria-hidden={!humanFirst}
				className={`${paper} ${humanFirst ? "end-0 bottom-0 z-10 rotate-0" : "start-0 top-0 z-0 -rotate-2 rtl:rotate-2"}`}
			>
				<DavideResume />
			</div>
		</div>
	);
}
