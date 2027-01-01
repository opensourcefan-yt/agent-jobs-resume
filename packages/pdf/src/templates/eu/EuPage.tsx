import type { TemplatePageProps } from "../../document";
import type { Style } from "../../forme/style-types";
import type { TemplateColorRoles, TemplateStyleContext, TemplateStyleSlots } from "../shared/types";
import { useMemo } from "react";
import { Page, StyleSheet, View } from "#react-pdf-renderer";
import { useRender } from "../../context";
import { findSection } from "../../section-title";
import {
	SemanticNodeKeyProvider,
	useRenderedSectionIds,
	useResolvedNode,
	useSemanticNodeVisible,
	useSemanticSectionNodeKey,
} from "../../semantic/context";
import { semanticNodeKeys } from "../../semantic/node-keys";
import { TemplateProvider, useTemplatePageNodeKey } from "../shared/context";
import { filterSections } from "../shared/filtering";
import { hasTemplatePicture } from "../shared/picture";
import { Heading, SemanticHeaderPicture, SemanticHeaderView, SemanticRegionView, Text } from "../shared/primitives";
import { Section } from "../shared/sections";
import { composeStyles, headerNameLineHeight } from "../shared/styles";
import { createIconSlot, useTemplateBase } from "../shared/template-base";
import { europassMessages } from "./messages";

/**
 * Europass-compatible layout, modelled on the official Europass CV structure:
 * clean white page, blue section labels in a left column, dates in a left
 * column inside each entry, a CEFR language table, digital skills and a
 * declaration/signature block. It is not an official Europass document.
 */
const EU_BLUE = "#004494";
const EU_BLUE_DARK = "#003366";
const EU_BLUE_LIGHT = "#dbe7f3";
const EU_GREY = "#5a6b7c";
const EU_LINE = "#b9c9da";
const LABEL_WIDTH = 118;
const DATE_WIDTH = 92;

type EuStyles = Omit<TemplateStyleSlots, "page"> & {
	page: Style;
	header: Style;
	headerLabel: Style;
	headerMain: Style;
	picture: Style;
	kicker: Style;
	headerName: Style;
	headline: Style;
	contactRow: Style;
	contactLabel: Style;
	contactValue: Style;
	sectionRow: Style;
	sectionLabel: Style;
	sectionContent: Style;
	entryRow: Style;
	entryDate: Style;
	entryBody: Style;
	entryTitle: Style;
	entryMeta: Style;
	table: Style;
	tableHeaderRow: Style;
	tableRow: Style;
	tableCell: Style;
	tableCellFirst: Style;
	tableHeaderCell: Style;
	skillRow: Style;
	skillName: Style;
	skillDetail: Style;
	declaration: Style;
	declarationText: Style;
	signatureRow: Style;
	signatureCell: Style;
	signatureLine: Style;
	mark: Style;
};

type EuTemplate = { colors: TemplateColorRoles; styles: EuStyles };

export const EuPage = ({ page, pageSize, pageMinHeightStyle, showHeader, pageNumber }: TemplatePageProps) => {
	const data = useRender();
	const pageNodeKey = semanticNodeKeys.page(pageNumber);
	const { style: semanticPageStyle, size: semanticPageSize, ...semanticPageProps } = useResolvedNode(pageNodeKey);
	const { colors, styles } = useEuTemplate();
	// Europass is a single column: sidebar sections follow the main ones.
	const mainSectionIds = useRenderedSectionIds(pageNodeKey, filterSections(page.main, data));
	const sidebarSectionIds = useRenderedSectionIds(pageNodeKey, filterSections(page.sidebar, data));
	const sectionIds = [...mainSectionIds, ...(page.fullWidth ? [] : sidebarSectionIds)];

	return (
		<Page
			{...semanticPageProps}
			size={semanticPageSize ?? pageSize}
			style={composeStyles(styles.page, pageMinHeightStyle, semanticPageStyle)}
		>
			<TemplateProvider pageNodeKey={pageNodeKey} styles={styles} colors={colors}>
				{showHeader && <Header styles={styles} />}
				<SemanticRegionView region="main" style={{ rowGap: 11 }}>
					{sectionIds.map((section) => (
						<EuSection
							key={section}
							section={section}
							styles={styles}
							languagesRendered={sectionIds.includes("languages")}
							skillsRendered={sectionIds.includes("skills")}
						/>
					))}
				</SemanticRegionView>
				{showHeader && <Declaration styles={styles} />}
			</TemplateProvider>
		</Page>
	);
};

const Label = ({ styles, children }: { styles: EuStyles; children: string }) => (
	<View style={styles.sectionLabel} data-eu-label>
		<Text bindSemanticNode={false} style={{ color: EU_BLUE, textTransform: "uppercase" }}>
			{children}
		</Text>
	</View>
);

const EuSection = ({
	section,
	styles,
	languagesRendered,
	skillsRendered,
}: {
	section: string;
	styles: EuStyles;
	languagesRendered: boolean;
	skillsRendered: boolean;
}) => {
	const data = useRender();
	const messages = europassMessages(data.metadata.page.locale);
	// Official Europass has one Personal skills section: languages and digital skills together. Only merge
	// when the languages section itself is on the page, or the digital skills would vanish with it.
	if (section === "skills" && languagesRendered && data.sections.languages.items.some((item) => !item.hidden))
		return null;
	const labels: Record<string, string> = {
		summary: messages.profile,
		experience: messages.workExperience,
		education: messages.educationAndTraining,
		languages: messages.personalSkills,
		skills: messages.personalSkills,
		profiles: messages.onlineProfiles,
		projects: messages.projects,
		certifications: messages.certificates,
		awards: messages.honoursAndAwards,
		publications: messages.publications,
		volunteer: messages.volunteering,
		interests: messages.interests,
		references: messages.references,
	};
	// A title the user typed wins over the Europass label, like in every other template.
	const storedTitle = findSection(data, section)?.title.trim();
	const label = storedTitle || labels[section] || section;
	const custom = ["experience", "education", "languages", "skills", "profiles"].includes(section);
	const row = (
		<View style={styles.sectionRow} data-eu-section-row>
			<Label styles={styles}>{label}</Label>
			<View style={styles.sectionContent} data-eu-content>
				{section === "experience" ? (
					<ExperienceEntries styles={styles} />
				) : section === "education" ? (
					<EducationEntries styles={styles} />
				) : section === "languages" ? (
					<View style={{ rowGap: 12 }}>
						<LanguageTable styles={styles} />
						{skillsRendered ? (
							<EuSemanticSection sectionId="skills">
								<DigitalSkills />
							</EuSemanticSection>
						) : null}
					</View>
				) : section === "skills" ? (
					<DigitalSkills />
				) : section === "profiles" ? (
					<Profiles styles={styles} />
				) : (
					<Section section={section} placement="main" showHeading={false} />
				)}
			</View>
		</View>
	);
	// Sections rendered by the shared Section already carry their semantic node; the Europass-specific
	// ones need it here or they vanish from the page map and semantic stylesheet.
	return custom ? <EuSemanticSection sectionId={section}>{row}</EuSemanticSection> : row;
};

/** The semantic section node for a Europass-rendered section, as SectionShell emits for shared sections. */
const EuSemanticSection = ({ sectionId, children }: { sectionId: string; children: React.ReactNode }) => {
	const pageNodeKey = useTemplatePageNodeKey();
	const sectionNodeKey = useSemanticSectionNodeKey(pageNodeKey, sectionId);
	const resolved = useResolvedNode(sectionNodeKey);
	const visible = useSemanticNodeVisible(sectionNodeKey);
	if (!visible) return null;
	return (
		<SemanticNodeKeyProvider nodeKey={sectionNodeKey}>
			<View style={resolved.style} data-resume-node={sectionNodeKey}>
				{children}
			</View>
		</SemanticNodeKeyProvider>
	);
};

const Entry = ({
	styles,
	date,
	title,
	meta,
	description,
	extraLines = [],
}: {
	styles: EuStyles;
	date: string;
	title: string;
	meta: string;
	description?: string;
	extraLines?: string[];
}) => (
	<View style={styles.entryRow} data-eu-entry>
		<View style={styles.entryDate} data-eu-date>
			<Text bindSemanticNode={false} style={{ color: EU_GREY }}>
				{date}
			</Text>
		</View>
		<View style={styles.entryBody} data-eu-body>
			{title ? (
				<Text bindSemanticNode={false} style={styles.entryTitle} data-eu-entry-title>
					{title}
				</Text>
			) : null}
			{meta ? (
				<Text bindSemanticNode={false} style={styles.entryMeta} data-eu-entry-meta>
					{meta}
				</Text>
			) : null}
			{[...descriptionLines(description), ...extraLines].map((line, index) => (
				<Text key={index} bindSemanticNode={false} data-eu-entry-line>
					{line}
				</Text>
			))}
		</View>
	</View>
);

/** Description HTML as plain Europass lines: list items keep their bullet, paragraphs stay paragraphs. */
const descriptionLines = (html?: string): string[] => {
	if (!html) return [];
	const decode = (value: string) =>
		value
			.replace(/&nbsp;/g, " ")
			.replace(/&amp;/g, "&")
			.replace(/&lt;/g, "<")
			.replace(/&gt;/g, ">")
			.replace(/&quot;/g, '"')
			.replace(/&#39;/g, "'");
	const items = [...html.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map((match) =>
		decode((match[1] ?? "").replace(/<[^>]+>/g, " "))
			.replace(/\s+/g, " ")
			.trim(),
	);
	if (items.length > 0) return items.filter(Boolean).map((item) => `• ${item}`);
	const text = decode(html.replace(/<\/p>/gi, "\n").replace(/<[^>]+>/g, " "))
		.split("\n")
		.map((line) => line.replace(/\s+/g, " ").trim())
		.filter(Boolean);
	return text;
};

const ExperienceEntries = ({ styles }: { styles: EuStyles }) => {
	const { sections } = useRender();
	return (
		<View style={{ rowGap: 7 }}>
			{sections.experience.items
				.filter((item) => !item.hidden)
				.map((item) => (
					<Entry
						key={item.id}
						styles={styles}
						date={item.period}
						title={item.position || item.company}
						meta={[item.position ? item.company : "", item.location].filter(Boolean).join(" · ")}
						description={item.description}
						extraLines={item.roles
							.filter((role) => role.position.trim())
							.flatMap((role) => [
								[role.position, role.period].filter(Boolean).join(" · "),
								...descriptionLines(role.description),
							])
							.filter(Boolean)}
					/>
				))}
		</View>
	);
};

const EducationEntries = ({ styles }: { styles: EuStyles }) => {
	const { sections } = useRender();
	return (
		<View style={{ rowGap: 7 }}>
			{sections.education.items
				.filter((item) => !item.hidden)
				.map((item) => (
					<Entry
						key={item.id}
						styles={styles}
						date={item.period}
						title={item.degree || item.area || item.school}
						meta={[item.degree && item.area ? item.area : "", item.school, item.location, item.grade]
							.filter(Boolean)
							.join(" · ")}
						description={item.description}
					/>
				))}
		</View>
	);
};

const LanguageTable = ({ styles }: { styles: EuStyles }) => {
	const { sections, metadata } = useRender();
	const messages = europassMessages(metadata.page.locale);
	const items = sections.languages.items.filter((item) => !item.hidden);
	const motherTongues = items.filter((item) => /native|mother/i.test(item.fluency));
	const others = items.filter((item) => !motherTongues.includes(item));
	const columns = [messages.level];
	return (
		<View style={{ rowGap: 6 }}>
			{motherTongues.length > 0 && (
				<Text bindSemanticNode={false} style={{ color: EU_BLUE_DARK, fontWeight: 600 }}>
					{messages.motherTongue}
				</Text>
			)}
			{motherTongues.map((item) => (
				<View key={item.id} style={styles.skillRow} data-eu-skill-row>
					<Text bindSemanticNode={false} style={styles.skillName}>
						{item.language}
					</Text>
					<Text bindSemanticNode={false} style={styles.skillDetail}>
						{""}
					</Text>
				</View>
			))}
			{others.length > 0 && (
				<Text bindSemanticNode={false} style={{ color: EU_BLUE_DARK, fontWeight: 600 }}>
					{messages.otherLanguages}
				</Text>
			)}
			{others.length > 0 && (
				<View style={styles.table}>
					<View style={styles.tableHeaderRow}>
						<Text bindSemanticNode={false} style={[styles.tableHeaderCell, styles.tableCellFirst]}>
							{messages.language}
						</Text>
						{columns.map((column) => (
							<Text key={column} bindSemanticNode={false} style={styles.tableHeaderCell}>
								{column}
							</Text>
						))}
					</View>
					{others.map((item) => (
						<View key={item.id} style={styles.tableRow}>
							<Text bindSemanticNode={false} style={[styles.tableCell, styles.tableCellFirst]}>
								{item.language}
							</Text>
							<Text bindSemanticNode={false} style={styles.tableCell}>
								{item.fluency}
							</Text>
						</View>
					))}
				</View>
			)}
			<Text bindSemanticNode={false} style={{ color: EU_GREY, fontSize: 8 }}>
				{messages.levelsNote}
			</Text>
		</View>
	);
};

const DigitalSkills = () => {
	const { sections, metadata } = useRender();
	const messages = europassMessages(metadata.page.locale);
	if (!sections.skills.items.some((item) => !item.hidden)) return null;
	return (
		<View style={{ rowGap: 6 }}>
			<Text bindSemanticNode={false} style={{ color: EU_BLUE_DARK, fontWeight: 600 }}>
				{messages.digitalCompetence}
			</Text>
			<Text bindSemanticNode={false}>
				{sections.skills.items
					.filter((item) => !item.hidden)
					.map((item) => [item.name, item.proficiency, item.keywords.join(", ")].filter(Boolean).join(" · "))
					.join(" · ")}
			</Text>
		</View>
	);
};

const Profiles = ({ styles }: { styles: EuStyles }) => {
	const { sections } = useRender();
	return (
		<View style={{ rowGap: 4 }}>
			{sections.profiles.items
				.filter((item) => !item.hidden)
				.map((item) => (
					<View key={item.id} style={styles.skillRow} data-eu-skill-row>
						<Text bindSemanticNode={false} style={styles.skillName}>
							{item.network}
						</Text>
						<Text bindSemanticNode={false} style={styles.skillDetail}>
							{item.website.label || item.website.url || item.username}
						</Text>
					</View>
				))}
		</View>
	);
};

const Header = ({ styles }: { styles: EuStyles }) => {
	const { basics, picture, metadata } = useRender();
	const messages = europassMessages(metadata.page.locale);
	const contacts: [string, string][] = [
		[messages.email, basics.email],
		[messages.phone, basics.phone],
		[messages.location, basics.location],
		[messages.website, basics.website.label || basics.website.url],
		...basics.customFields.map((field): [string, string] => ["", field.text || field.link]),
	].filter(([, value]) => value?.trim()) as [string, string][];
	return (
		<SemanticHeaderView style={styles.header} data-eu-header>
			<View style={styles.headerLabel} data-eu-label>
				<Text bindSemanticNode={false} style={styles.kicker}>
					{messages.curriculumVitae}
				</Text>
				<Text bindSemanticNode={false} style={{ color: EU_BLUE, textTransform: "uppercase" }}>
					{messages.personalInformation}
				</Text>
			</View>
			<View style={styles.headerMain} data-eu-content>
				<Heading style={styles.headerName}>{basics.name}</Heading>
				{basics.headline ? (
					<Text bindSemanticNode={false} style={styles.headline}>
						{basics.headline}
					</Text>
				) : null}
				{contacts.map(([label, value]) => (
					<View key={label} style={styles.contactRow}>
						<Text bindSemanticNode={false} style={styles.contactLabel}>
							{label}
						</Text>
						<Text bindSemanticNode={false} style={styles.contactValue}>
							{value}
						</Text>
					</View>
				))}
			</View>
			{hasTemplatePicture(picture) && <SemanticHeaderPicture src={picture.url} style={styles.picture} />}
		</SemanticHeaderView>
	);
};

const Declaration = ({ styles }: { styles: EuStyles }) => {
	const { basics, metadata, renderOptions } = useRender();
	const messages = europassMessages(metadata.page.locale);
	const displayDate = renderOptions.displayDate
		? new Intl.DateTimeFormat(metadata.page.locale, {
				day: "numeric",
				month: "long",
				year: "numeric",
				timeZone: "UTC",
			}).format(new Date(`${renderOptions.displayDate}T12:00:00Z`))
		: "";
	return (
		<View style={styles.declaration}>
			<View style={styles.sectionRow} data-eu-section-row>
				<Label styles={styles}>{messages.declaration}</Label>
				<View style={styles.sectionContent} data-eu-content>
					<Text bindSemanticNode={false} style={styles.declarationText}>
						{messages.declarationText}
					</Text>
					<View style={styles.signatureRow}>
						<View style={styles.signatureCell}>
							<Text bindSemanticNode={false} style={{ color: EU_GREY }}>
								{messages.date}
							</Text>
							{displayDate ? (
								<Text bindSemanticNode={false} data-eu-declaration-date>
									{displayDate}
								</Text>
							) : null}
							<View style={styles.signatureLine} />
						</View>
						<View style={styles.signatureCell}>
							<Text bindSemanticNode={false} style={{ color: EU_GREY }}>
								{messages.signature}
							</Text>
							<Text bindSemanticNode={false}>{basics.name}</Text>
							<View style={styles.signatureLine} />
						</View>
					</View>
				</View>
			</View>
			<Text bindSemanticNode={false} style={styles.mark}>
				4JR
			</Text>
		</View>
	);
};

const useEuTemplate = (): EuTemplate => {
	const { metadata, r, foreground, metrics, base } = useTemplateBase();
	const body = metadata.typography.body.fontSize;

	return useMemo(() => {
		const colors: TemplateColorRoles = { foreground, background: "#ffffff", primary: EU_BLUE };
		const baseStyles = StyleSheet.create({
			...base,
			page: {
				...base.page,
				backgroundColor: "#ffffff",
				color: "#1a1a1a",
				paddingHorizontal: metrics.page.paddingHorizontal,
				paddingVertical: metrics.page.paddingVertical,
				rowGap: 11,
			},
			section: { flexDirection: "column", rowGap: metrics.gapY(0.25) },
			item: { rowGap: metrics.gapY(0.125) },
			levelContainer: { width: "100%" },
			levelItem: { borderColor: EU_BLUE },
			levelItemActive: { backgroundColor: EU_BLUE },
			header: {
				flexDirection: r.row,
				alignItems: "flex-start",
				columnGap: metrics.gapX(1.25),
				borderBottomWidth: 2,
				borderBottomColor: EU_BLUE,
				paddingBottom: metrics.gapY(0.75),
			},
			headerLabel: { width: LABEL_WIDTH, flexShrink: 0, rowGap: 6, paddingTop: 4 },
			headerMain: { flex: 1, rowGap: 4 },
			picture: { width: 84, height: 105, objectFit: "cover", borderWidth: 1, borderColor: EU_LINE },
			kicker: { color: EU_GREY, fontSize: body * 0.95, textTransform: "uppercase" },
			headerName: {
				color: EU_BLUE_DARK,
				fontSize: metadata.typography.heading.fontSize * 1.7,
				lineHeight: headerNameLineHeight,
			},
			headline: { color: EU_BLUE, fontSize: body * 1.1 },
			contactRow: { flexDirection: r.row, columnGap: metrics.gapX(0.75) },
			contactLabel: { width: 64, flexShrink: 0, color: EU_GREY },
			contactValue: { flex: 1 },
			sectionRow: { flexDirection: r.row, columnGap: metrics.gapX(1.25), alignItems: "flex-start" },
			sectionLabel: { width: LABEL_WIDTH, flexShrink: 0, paddingTop: 1 },
			sectionContent: { flex: 1 },
			entryRow: { flexDirection: r.row, columnGap: metrics.gapX(1), alignItems: "flex-start" },
			entryDate: { width: DATE_WIDTH, flexShrink: 0, paddingTop: 1 },
			entryBody: { flex: 1, rowGap: 2 },
			entryTitle: { fontWeight: 600, color: "#1a1a1a" },
			entryMeta: { color: EU_BLUE_DARK },
			table: { borderWidth: 1, borderColor: EU_LINE },
			tableHeaderRow: { flexDirection: r.row, backgroundColor: EU_BLUE_LIGHT },
			tableRow: { flexDirection: r.row, borderTopWidth: 1, borderTopColor: EU_LINE },
			tableCell: { flex: 1, paddingHorizontal: 6, paddingVertical: 4, textAlign: "center" },
			tableCellFirst: { flex: 1.4, textAlign: "left", fontWeight: 600 },
			tableHeaderCell: {
				flex: 1,
				paddingHorizontal: 6,
				paddingVertical: 4,
				textAlign: "center",
				color: EU_BLUE_DARK,
				fontSize: body * 0.85,
			},
			skillRow: { flexDirection: r.row, columnGap: metrics.gapX(1), alignItems: "flex-start" },
			skillName: { width: DATE_WIDTH, flexShrink: 0, fontWeight: 600 },
			skillDetail: { flex: 1 },
			declaration: { rowGap: 6 },
			declarationText: { fontSize: body * 0.92 },
			signatureRow: { flexDirection: r.row, columnGap: metrics.gapX(2), marginTop: 8 },
			signatureCell: { flex: 1, rowGap: 12 },
			signatureLine: { borderBottomWidth: 1, borderBottomColor: EU_GREY },
			mark: { color: EU_GREY, fontSize: body * 0.8, textAlign: "right" },
			sectionHeading: { color: EU_BLUE, textTransform: "uppercase" },
		});
		const accentFor = ({ colors }: TemplateStyleContext) => colors.primary;
		return {
			colors,
			styles: {
				...baseStyles,
				levelItem: () => ({ borderColor: EU_BLUE }),
				levelItemActive: () => ({ backgroundColor: EU_BLUE }),
				icon: createIconSlot({ metadata, accentFor }),
			} satisfies EuStyles,
		};
	}, [metadata, r, metrics, base, foreground, body]);
};
