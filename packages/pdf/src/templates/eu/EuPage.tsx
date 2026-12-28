import type { TemplatePageProps } from "../../document";
import type { Style } from "../../forme/style-types";
import type { TemplateColorRoles, TemplateStyleContext, TemplateStyleSlots } from "../shared/types";
import { useMemo } from "react";
import { Page, StyleSheet, View } from "#react-pdf-renderer";
import { useRender } from "../../context";
import { useRenderedSectionIds, useResolvedNode } from "../../semantic/context";
import { semanticNodeKeys } from "../../semantic/node-keys";
import {
	CustomFieldContactItem,
	EmailContactItem,
	LocationContactItem,
	PhoneContactItem,
	WebsiteContactItem,
} from "../shared/contact-item";
import { TemplateProvider } from "../shared/context";
import { filterSections } from "../shared/filtering";
import { getTemplateMetrics } from "../shared/metrics";
import { hasTemplatePicture } from "../shared/picture";
import {
	Heading,
	SemanticContactListView,
	SemanticHeaderPicture,
	SemanticHeaderView,
	SemanticRegionView,
	Text,
} from "../shared/primitives";
import { Section } from "../shared/sections";
import { composeStyles, headerNameLineHeight } from "../shared/styles";
import { createIconSlot, useTemplateBase } from "../shared/template-base";

const EU_BLUE = "#003399";
const EU_GOLD = "#ffcc00";

type EuStyles = Omit<TemplateStyleSlots, "page"> & {
	page: Style;
	header: Style;
	picture: Style;
	headerTitle: Style;
	headerIdentity: Style;
	headerName: Style;
	contactList: Style;
	contactItem: Style;
	sectionGroup: Style;
	declaration: Style;
	declarationText: Style;
	mark: Style;
};

type EuTemplate = {
	colors: TemplateColorRoles;
	styles: EuStyles;
};

type EuHeaderProps = {
	styles: EuStyles;
};

export const EuPage = ({ page, pageSize, pageMinHeightStyle, showHeader, pageNumber }: TemplatePageProps) => {
	const data = useRender();
	const pageNodeKey = semanticNodeKeys.page(pageNumber);
	const { style: semanticPageStyle, size: semanticPageSize, ...semanticPageProps } = useResolvedNode(pageNodeKey);
	const { metadata } = data;
	const { colors, styles } = useEuTemplate();
	const metrics = getTemplateMetrics(metadata.page);
	const mainSections = useRenderedSectionIds(pageNodeKey, filterSections(page.main, data));
	const sidebarSections = useRenderedSectionIds(pageNodeKey, filterSections(page.sidebar, data));

	return (
		<Page
			{...semanticPageProps}
			size={semanticPageSize ?? pageSize}
			style={composeStyles(styles.page, pageMinHeightStyle, semanticPageStyle)}
		>
			<TemplateProvider pageNodeKey={pageNodeKey} styles={styles} colors={colors}>
				{showHeader && <Header styles={styles} />}

				<SemanticRegionView region="main" style={composeStyles(styles.sectionGroup, { rowGap: metrics.sectionGap })}>
					{mainSections.map((section) => (
						<Section key={section} section={section} placement="main" />
					))}
				</SemanticRegionView>

				{!page.fullWidth && (
					<SemanticRegionView
						region="sidebar"
						style={composeStyles(styles.sectionGroup, { rowGap: metrics.sectionGap })}
					>
						{sidebarSections.map((section) => (
							<Section key={section} section={section} placement="sidebar" />
						))}
					</SemanticRegionView>
				)}
				<View style={styles.declaration}>
					<Text bindSemanticNode={false} style={styles.declarationText}>
						I declare that the information in this resume is true and complete. Europass-compatible layout by Agent4Jobs
						Resume; not an official Europass document.
					</Text>
					<Text bindSemanticNode={false} style={styles.mark}>
						4JR
					</Text>
				</View>
			</TemplateProvider>
		</Page>
	);
};

const Header = ({ styles }: EuHeaderProps) => {
	const { basics, picture } = useRender();
	const white = { color: "#ffffff" };
	return (
		<SemanticHeaderView style={styles.header}>
			{hasTemplatePicture(picture) && <SemanticHeaderPicture src={picture.url} style={styles.picture} />}
			<View style={styles.headerTitle}>
				<View style={styles.headerIdentity}>
					<Heading style={styles.headerName}>{basics.name}</Heading>
					<Text style={white}>{basics.headline}</Text>
				</View>
				<SemanticContactListView style={styles.contactList}>
					<EmailContactItem email={basics.email} style={styles.contactItem} textStyle={white} />
					<PhoneContactItem phone={basics.phone} style={styles.contactItem} textStyle={white} />
					<LocationContactItem location={basics.location} style={styles.contactItem} textStyle={white} />
					<WebsiteContactItem website={basics.website} style={styles.contactItem} textStyle={white} />
					{basics.customFields.map((field) => (
						<CustomFieldContactItem key={field.id} field={field} style={styles.contactItem} textStyle={white} />
					))}
				</SemanticContactListView>
			</View>
		</SemanticHeaderView>
	);
};

const useEuTemplate = (): EuTemplate => {
	const { metadata, r, foreground, background, primary, metrics, base } = useTemplateBase();

	return useMemo(() => {
		const colors: TemplateColorRoles = { foreground, background, primary };

		const baseStyles = StyleSheet.create({
			...base,
			page: {
				...base.page,
				paddingHorizontal: metrics.page.paddingHorizontal,
				paddingVertical: metrics.page.paddingVertical,
				rowGap: metrics.sectionGap,
			},
			section: {
				flexDirection: "column",
				rowGap: metrics.gapY(0.25),
			},
			item: {
				rowGap: metrics.gapY(0.125),
			},
			levelContainer: {
				width: "100%",
			},
			levelItem: {
				borderColor: primary,
			},
			levelItemActive: {
				backgroundColor: primary,
			},
			header: {
				flexDirection: r.row,
				alignItems: "center",
				columnGap: metrics.gapX(1),
				backgroundColor: EU_BLUE,
				borderBottomWidth: 3,
				borderBottomColor: EU_GOLD,
				marginHorizontal: -metrics.page.paddingHorizontal,
				marginTop: -metrics.page.paddingVertical,
				paddingHorizontal: metrics.page.paddingHorizontal,
				paddingVertical: metrics.page.paddingVertical,
				color: "#ffffff",
			},
			picture: { ...base.picture, borderWidth: 2, borderColor: "#ffffff" },
			headerTitle: {
				flex: 1,
				rowGap: metrics.gapY(0.5),
			},
			headerIdentity: {
				...r.headerIdentity,
				rowGap: metrics.gapY(0.35),
			},
			headerName: {
				color: "#ffffff",
				fontSize: metadata.typography.heading.fontSize * 1.5,
				lineHeight: headerNameLineHeight,
			},
			contactList: {
				flexDirection: r.row,
				flexWrap: "wrap",
				rowGap: metrics.gapY(0.125),
				columnGap: metrics.gapX(0.75),
			},
			contactItem: {
				color: "#ffffff",
				flexDirection: r.row,
				alignItems: "center",
				columnGap: metrics.gapX(1 / 6),
			},
			sectionHeading: {
				color: EU_BLUE,
				textTransform: "uppercase",
				borderBottomWidth: 1,
				borderBottomColor: EU_BLUE,
				paddingBottom: metrics.gapY(0.15),
			},
			sectionGroup: {},
			declaration: {
				flexDirection: r.row,
				alignItems: "flex-end",
				columnGap: metrics.gapX(1),
				borderTopWidth: 1,
				borderTopColor: EU_BLUE,
				paddingTop: metrics.gapY(0.35),
			},
			declarationText: { flex: 1, fontSize: metadata.typography.body.fontSize * 0.82, color: foreground },
			mark: { color: EU_BLUE, fontSize: metadata.typography.body.fontSize * 0.9 },
		});

		const accentFor = ({ colors }: TemplateStyleContext) => colors.primary;

		return {
			colors,
			styles: {
				...baseStyles,
				levelItem: (context) => ({ borderColor: accentFor(context) }),
				levelItemActive: (context) => ({ backgroundColor: accentFor(context) }),
				icon: createIconSlot({ metadata, accentFor }),
			} satisfies EuStyles,
		};
	}, [metadata, r, primary, metrics, base, foreground, background]);
};
