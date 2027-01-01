import { t } from "@lingui/core/macro";
import { useHumanAgentTab } from "@/features/agent-profile/human-agent-tab";

const paper =
	"absolute h-[614px] w-[434px] overflow-hidden rounded-paper bg-paper shadow-page transition-all duration-500 motion-reduce:transition-none";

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
				<img src="/templates/thumb/osfo.webp" alt="" className="size-full object-cover" />
			</div>
			<div
				data-design="paper"
				data-resume="davide"
				aria-hidden={!humanFirst}
				className={`${paper} ${humanFirst ? "end-0 bottom-0 z-10 rotate-0" : "start-0 top-0 z-0 -rotate-2 rtl:rotate-2"}`}
			>
				<img src="/templates/thumb/davide-savo.webp" alt="" className="size-full object-cover" />
			</div>
		</div>
	);
}
