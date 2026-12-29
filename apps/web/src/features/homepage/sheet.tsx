import type { MessageDescriptor } from "@lingui/core";
import type { CSSProperties, ReactNode } from "react";
import { msg, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { Icon } from "@reactive-resume/ui/components/icon";

/*
 * The demo resume page that every scene shows: Alex Morgan's resume, in one of seven looks. Everything is sized in
 * cqw so a page reads the same at any width. The scenes steer it through inherited CSS variables:
 *   --chk        Check's scan progress; ticks each section heading as the scan passes it.
 *   --dw         Check's date warning; flags the second job's mixed date format.
 *   --kwa..--kwd Tailor's keyword matches; highlights each matched phrase and adds the new skill.
 */

const fonts = {
	sans: "var(--font-ui)",
	serif: "var(--font-display)",
	mono: "var(--font-mono)",
	display: "var(--font-display)",
};

export type SheetTemplate = {
	name: MessageDescriptor;
	root: CSSProperties;
	header: CSSProperties;
	/** How the header lines up: flex-start or center. */
	align: "flex-start" | "center";
	title: CSSProperties;
	subtitleColor: string;
	heading: CSSProperties;
	columns: string;
	main: CSSProperties;
	side: CSSProperties;
};

const bodyText = (family: string, size = "1.75cqw") => ({ fontFamily: family, fontSize: size });

export const sheetTemplates: SheetTemplate[] = [
	{
		name: msg`Classic`,
		root: { ...bodyText(fonts.sans), "--accent-ink": "oklch(0.48 0.1 150)" } as CSSProperties,
		header: { margin: "0 8cqw", padding: "8cqw 0 3.6cqw", borderBottom: "0.25cqw solid oklch(0.48 0.1 150)" },
		align: "flex-start",
		title: { fontFamily: fonts.serif, fontSize: "6.6cqw", fontWeight: 500, letterSpacing: "-.015em" },
		subtitleColor: "oklch(0.48 0.1 150)",
		heading: {
			fontFamily: fonts.sans,
			fontSize: "1.6cqw",
			fontWeight: 700,
			textTransform: "uppercase",
			letterSpacing: ".14em",
		},
		columns: "minmax(0,1fr)",
		main: { padding: "4.4cqw 8cqw 3.6cqw" },
		side: { order: 2, padding: "0 8cqw 6cqw", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)" },
	},
	{
		name: msg`Sidebar`,
		root: { ...bodyText(fonts.sans), "--accent-ink": "oklch(0.45 0.1 250)" } as CSSProperties,
		header: { padding: "7.5cqw 7cqw 5cqw", background: "oklch(0.965 0.012 250)" },
		align: "flex-start",
		title: { fontFamily: fonts.sans, fontSize: "6cqw", fontWeight: 700, letterSpacing: "-.03em" },
		subtitleColor: "oklch(0.45 0.1 250)",
		heading: {
			fontFamily: fonts.sans,
			fontSize: "2.1cqw",
			fontWeight: 700,
			borderBottom: "0.2cqw solid oklch(0.45 0.1 250 / .25)",
			paddingBottom: "0.8cqw",
		},
		columns: "minmax(0,34fr) minmax(0,66fr)",
		main: { padding: "4.4cqw 7cqw 4cqw 5cqw" },
		side: {
			order: 0,
			padding: "1cqw 4.5cqw 6cqw 7cqw",
			background: "oklch(0.965 0.012 250)",
			gridTemplateColumns: "minmax(0,1fr)",
		},
	},
	{
		name: msg`Banner`,
		root: { ...bodyText(fonts.sans), "--accent-ink": "oklch(0.5 0.12 40)" } as CSSProperties,
		header: { padding: "8cqw 8cqw 6cqw", background: "oklch(0.5 0.12 40)", color: "#fff", textAlign: "center" },
		align: "center",
		title: {
			fontFamily: fonts.serif,
			fontSize: "7cqw",
			fontWeight: 400,
			fontStyle: "italic",
			letterSpacing: "-.015em",
		},
		subtitleColor: "oklch(0.95 0.03 60)",
		heading: { fontFamily: fonts.serif, fontSize: "2.7cqw", fontWeight: 500, fontStyle: "italic" },
		columns: "minmax(0,68fr) minmax(0,32fr)",
		main: { padding: "5cqw 4cqw 4cqw 7cqw" },
		side: {
			order: 2,
			padding: "5cqw 6cqw 6cqw 4cqw",
			borderInlineStart: "0.15cqw solid oklch(0.9 0.006 95)",
			gridTemplateColumns: "minmax(0,1fr)",
		},
	},
	{
		name: msg`Mono`,
		root: { ...bodyText(fonts.mono, "1.42cqw"), "--accent-ink": "oklch(0.25 0.01 95)" } as CSSProperties,
		header: { margin: "0 8cqw", padding: "8cqw 0 4cqw", borderBottom: "0.2cqw dashed oklch(0.3 0.01 95)" },
		align: "flex-start",
		title: {
			fontFamily: fonts.mono,
			fontSize: "4.6cqw",
			fontWeight: 600,
			textTransform: "uppercase",
			letterSpacing: ".02em",
		},
		subtitleColor: "oklch(0.45 0.01 95)",
		heading: {
			fontFamily: fonts.mono,
			fontSize: "1.6cqw",
			fontWeight: 700,
			textTransform: "uppercase",
			letterSpacing: ".12em",
		},
		columns: "minmax(0,1fr)",
		main: { padding: "4.4cqw 8cqw 3.6cqw" },
		side: { order: 2, padding: "0 8cqw 6cqw", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)" },
	},
	{
		name: msg`Editorial`,
		root: { ...bodyText(fonts.serif, "1.95cqw"), "--accent-ink": "oklch(0.22 0.01 95)" } as CSSProperties,
		header: { margin: "0 7cqw", padding: "7cqw 0 3cqw", borderBottom: "0.6cqw solid oklch(0.2 0.01 95)" },
		align: "flex-start",
		title: {
			fontFamily: fonts.display,
			fontSize: "10.5cqw",
			fontWeight: 800,
			fontStretch: "62%",
			textTransform: "uppercase",
			letterSpacing: "-.02em",
		},
		subtitleColor: "oklch(0.48 0.1 150)",
		heading: {
			fontFamily: fonts.display,
			fontSize: "2.4cqw",
			fontWeight: 800,
			fontStretch: "80%",
			textTransform: "uppercase",
		},
		columns: "minmax(0,64fr) minmax(0,36fr)",
		main: { padding: "4.4cqw 4cqw 4cqw 7cqw" },
		side: { order: 2, padding: "4.4cqw 7cqw 6cqw 2cqw", gridTemplateColumns: "minmax(0,1fr)" },
	},
	{
		name: msg`Europass`,
		root: { ...bodyText(fonts.sans), "--accent-ink": "oklch(0.42 0.14 258)" } as CSSProperties,
		header: {
			padding: "7.5cqw 7cqw 5cqw",
			background: "oklch(0.42 0.14 258)",
			color: "#fff",
			borderBottom: "0.7cqw solid oklch(0.78 0.13 85)",
		},
		align: "flex-start",
		title: { fontFamily: fonts.sans, fontSize: "6.2cqw", fontWeight: 700, letterSpacing: "-.025em" },
		subtitleColor: "oklch(0.88 0.05 258)",
		heading: {
			fontFamily: fonts.sans,
			fontSize: "1.7cqw",
			fontWeight: 800,
			textTransform: "uppercase",
			letterSpacing: ".12em",
		},
		columns: "minmax(0,34fr) minmax(0,66fr)",
		main: { padding: "4.4cqw 7cqw 4cqw 5cqw" },
		side: {
			order: 0,
			padding: "1cqw 4.5cqw 6cqw 7cqw",
			background: "oklch(0.96 0.02 258)",
			gridTemplateColumns: "minmax(0,1fr)",
		},
	},
	{
		name: msg`Global`,
		root: { ...bodyText(fonts.sans), "--accent-ink": "oklch(0.3 0.02 260)" } as CSSProperties,
		header: { margin: "0 8cqw", padding: "7cqw 0 3.4cqw", borderBottom: "0.35cqw solid oklch(0.3 0.02 260)" },
		align: "flex-start",
		title: { fontFamily: fonts.sans, fontSize: "6.4cqw", fontWeight: 700, letterSpacing: "-.02em" },
		subtitleColor: "oklch(0.45 0.02 260)",
		heading: {
			fontFamily: fonts.sans,
			fontSize: "1.7cqw",
			fontWeight: 700,
			textTransform: "uppercase",
			letterSpacing: ".1em",
		},
		columns: "minmax(0,1fr)",
		main: { padding: "4.2cqw 8cqw 3.4cqw" },
		side: { order: 2, padding: "0 8cqw 6cqw", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)" },
	},
];

type KeywordProps = { id: "a" | "b" | "c" | "d"; children: ReactNode };

/** A phrase Tailor matches against the job posting. The scene draws a thread to it by `data-keyword`. */
function Keyword({ id, children }: KeywordProps) {
	return (
		<span data-keyword={id} className="sheet-keyword" style={{ "--k": `var(--kw${id}, 0)` } as CSSProperties}>
			{children}
		</span>
	);
}

function AlexProfileSummary() {
	return (
		<Trans>
			Product designer with nine years of experience building <Keyword id="a">design systems</Keyword> and research-led
			products for B2B teams.
		</Trans>
	);
}

function AlexResearchBullet() {
	return (
		<Trans>
			Led <Keyword id="b">user research</Keyword> for the onboarding redesign; activation rose from 31% to 44%.
		</Trans>
	);
}

function AlexAccessibilityBullet() {
	return (
		<Trans>
			Shipped <Keyword id="c">accessible</Keyword> checkout flows for web and iOS, meeting WCAG 2.1 AA.
		</Trans>
	);
}

/** The rewritten line the assistant suggests in Write, and the line the page carries everywhere else. */
const alexDesignSystemBullet = () =>
	t`Built a shared design system used by six product teams, cutting UI review time by 40%.`;

export function ProfileSummary() {
	return <>{t`IT technician in the sector since 1998, now working in first-level help desk. I build open-source projects with AI agents.`}</>;
}
export function ResearchBullet() {
	return <>{t`Client workstation setup, troubleshooting and user assistance.`}</>;
}
export function AccessibilityBullet() {
	return <>{t`Systems support and practical problem solving for end users.`}</>;
}
export const designSystemBullet = () => t`First-level support for users and workstations, on site and remotely.`;

type HeadingProps = {
	template: SheetTemplate;
	children: ReactNode /** Where in Check's scan it gets ticked. */;
	tick: number;
};

function Heading({ template, children, tick }: HeadingProps) {
	return (
		<h3
			className="mb-[1.2cqw] flex items-center justify-between leading-[1.3] text-(--accent-ink)"
			style={template.heading}
		>
			{children}
			<Icon
				name="check-circle"
				filled
				className="text-[oklch(0.5_0.12_150)] opacity-[clamp(0,calc((var(--chk,0)-var(--tick))*12),1)]"
				style={{ fontSize: "2.5cqw", "--tick": tick } as CSSProperties}
			/>
		</h3>
	);
}

type SheetProps = { template?: SheetTemplate; person?: "alex" | "davide" };

/** Alex Morgan's resume, as a page. Decorative: the scenes' own copy says what it shows. */
export function Sheet({ template = sheetTemplates[0] as SheetTemplate, person = "davide" }: SheetProps) {
	const davide = person === "davide";
	return (
		<div
			aria-hidden="true"
			className="@container absolute inset-0 overflow-hidden rounded-paper bg-paper text-start select-none"
		>
			<div className="absolute inset-0 flex flex-col leading-normal text-[oklch(0.3_0.01_95)]" style={template.root}>
				<header
					className="flex flex-col gap-[.7cqw] text-[oklch(0.22_0.01_95)]"
					style={{ alignItems: template.align, ...template.header }}
				>
					<span className="leading-none" style={template.title}>
						{davide ? t`Davide Savo` : t`Alex Morgan`}
					</span>
					<span className="text-[2.3cqw] font-medium" style={{ color: template.subtitleColor }}>
						{davide ? t`Help Desk Specialist` : t`Senior Product Designer`}
					</span>
					<span
						className="flex flex-wrap gap-x-[3cqw] gap-y-[.4cqw] text-[1.6cqw] opacity-78"
						style={{ justifyContent: template.align }}
					>
						<span>{davide ? "opensourcefan.yt+agent4jobs@gmail.com" : "alex@morgan.design"}</span>
						<span>{davide ? t`Genoa, Italy` : t`Lisbon, Portugal`}</span>
						<span>{davide ? "github.com/opensourcefan-yt" : "morgan.design"}</span>
					</span>
				</header>

				<div className="grid min-h-0 flex-1" style={{ gridTemplateColumns: template.columns }}>
					<div className="order-1 flex min-w-0 flex-col gap-[3.2cqw]" style={template.main}>
						<section>
							<Heading template={template} tick={0.1}>
								{t`Profile`}
							</Heading>
							<p>
								{davide ? <ProfileSummary /> : <AlexProfileSummary />}
							</p>
						</section>

						<section>
							<Heading template={template} tick={0.28}>
								{t`Experience`}
							</Heading>
							<div className="flex flex-col gap-[1.8cqw]">
								<div>
									<div className="flex justify-between gap-[2cqw]">
										<b className="font-semibold">{davide ? t`Help Desk, first level` : t`Lead Product Designer`}</b>
										<span className="whitespace-nowrap opacity-70">{davide ? t`2019 – Present`.replace("2019","2026") : t`2021 – Present`}</span>
									</div>
									<div className="opacity-78">{davide ? t`IT services · Genoa`.replace("IT","ICT") : t`Northwind Labs · Lisbon`}</div>
									<ul className="mt-[.6cqw] flex list-disc flex-col gap-[.4cqw] ps-[2.2cqw]">
										<li>{davide ? designSystemBullet() : alexDesignSystemBullet()}</li>
										{davide ? null : (
											<li><AlexResearchBullet /></li>
										)}
									</ul>
								</div>
								{davide ? (
									<div>
										<div className="flex justify-between gap-[2cqw]">
											<b className="font-semibold">{t`Help Desk, second and third level`}</b>
											<span className="grid justify-items-end whitespace-nowrap [--date-fixed:clamp(0,calc((var(--chk,1)-.72)*20),1)]">
												<span className="col-start-1 row-start-1 opacity-[calc(.7*(1-var(--dw,0))*(1-var(--date-fixed)))]">
													{"04/2019 – 2026"}
												</span>
												<span className="col-start-1 row-start-1 -mx-[.5cqw] rounded-[.4cqw] bg-[oklch(0.92_0.09_85)] px-[.5cqw] text-[oklch(0.4_0.09_70)] opacity-[var(--dw,0)] shadow-[0_0_0_.3cqw_oklch(0.75_0.13_80)]">
													{"04/2019 – 2026"}
												</span>
												<span className="col-start-1 row-start-1 opacity-[calc(.7*var(--date-fixed)*(1-var(--dw,0)))]">
													{"2019 – 2026"}
												</span>
											</span>
										</div>
										<div className="opacity-78">{t`IT services · Genoa`}</div>
										<ul className="mt-[.6cqw] flex list-disc flex-col gap-[.4cqw] ps-[2.2cqw]">
											<li><ResearchBullet /></li>
										</ul>
										<div className="mt-[.8cqw] flex justify-between gap-[2cqw]">
											<b className="font-semibold">{t`Client workstation technician`}</b>
											<span className="grid justify-items-end whitespace-nowrap [--date-fixed:clamp(0,calc((var(--chk,1)-.72)*20),1)]">
												<span className="col-start-1 row-start-1 opacity-[calc(.7*(1-var(--dw,0))*(1-var(--date-fixed)))]">
													{"04/2019 – 2026"}
												</span>
												<span className="col-start-1 row-start-1 -mx-[.5cqw] rounded-[.4cqw] bg-[oklch(0.92_0.09_85)] px-[.5cqw] text-[oklch(0.4_0.09_70)] opacity-[var(--dw,0)] shadow-[0_0_0_.3cqw_oklch(0.75_0.13_80)]">
													{"04/2019 – 2026"}
												</span>
												<span className="col-start-1 row-start-1 opacity-[calc(.7*var(--date-fixed)*(1-var(--dw,0)))]">
													{"2019 – 2026"}
												</span>
											</span>
										</div>
										<div className="opacity-78">{t`IT support · Genoa`}</div>
										<ul className="mt-[.6cqw] list-disc ps-[2.2cqw]">
											<li><AccessibilityBullet /></li>
										</ul>
									</div>
								) : (
									<div>
										<div className="flex justify-between gap-[2cqw]">
											<b className="font-semibold">{t`Product Designer`}</b>
											<span className="grid justify-items-end whitespace-nowrap">
												<span className="col-start-1 row-start-1 opacity-[calc(.7*(1-var(--dw,0)))]">
													{t`2017 – 2021`}
												</span>
												<span className="col-start-1 row-start-1 -mx-[.5cqw] rounded-[.4cqw] bg-[oklch(0.92_0.09_85)] px-[.5cqw] text-[oklch(0.4_0.09_70)] opacity-[var(--dw,0)] shadow-[0_0_0_.3cqw_oklch(0.75_0.13_80)]">
													{t`06/2017 – 2021`}
												</span>
											</span>
										</div>
										<div className="opacity-78">{t`Parcel & Co. · Porto`}</div>
										<ul className="mt-[.6cqw] list-disc ps-[2.2cqw]">
											<li><AlexAccessibilityBullet /></li>
										</ul>
									</div>
								)}
							</div>
						</section>

						<section>
							<Heading template={template} tick={0.5}>
								{t`Education`}
							</Heading>
							<div className="flex justify-between gap-[2cqw]">
								<b className="font-semibold">
									{davide ? t`Information forensics training` : t`BA, Communication Design`}
								</b>
								<span className="whitespace-nowrap opacity-70">{davide ? "2013 – 2014" : t`2013 – 2017`}</span>
							</div>
							<div className="opacity-78">
								{davide ? t`Windows, Linux and Apple systems, networks and data security` : t`University of Porto`}
							</div>
						</section>
					</div>

					<div className="grid min-w-0 content-start gap-[3.2cqw]" style={template.side}>
						<section>
							<Heading template={template} tick={0.66}>
								{t`Skills`}
							</Heading>
							<div className="flex flex-col gap-[.3cqw]">
								<span>{davide ? t`Help desk` : t`Design systems`}</span>
								<span>{davide ? t`Workstations` : t`User research`}</span>
								{davide ? <span>{"Windows"}</span> : null}
									<span>{davide ? t`Linux and Omarchy` : t`Accessibility`}</span>
									{davide ? <span>{"Android"}</span> : null}
								<span>{davide ? t`AI agents` : t`Prototyping`}</span>
								<span>{davide ? t`Open source` : t`Figma, HTML and CSS`}</span>
								<span className="block max-h-[calc(var(--kwd,0)*3em)] overflow-hidden opacity-[var(--kwd,0)]">
									<Keyword id="d">{t`Cross-functional leadership`}</Keyword>
								</span>
							</div>
						</section>
						<section>
							<Heading template={template} tick={0.8}>
								{t`Languages`}
							</Heading>
							<div className="flex flex-col gap-[.3cqw]">
								<span>{davide ? t`Italian (native)` : t`English (native)`}</span>
								<span>{davide ? "Romanian (A1)" : t`Portuguese (native)`}</span>
								<span>{davide ? "English (B1/B2)" : t`Spanish (B2)`}</span>
							</div>
						</section>
					</div>
				</div>
			</div>
		</div>
	);
}
