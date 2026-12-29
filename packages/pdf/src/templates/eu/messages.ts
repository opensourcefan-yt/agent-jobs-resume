import europassCatalog from "./europass-catalog.json";

/** The Europass template's fixed labels, in English; `europass-catalog.json` translates them (`pnpm pdf:translations`). */
const ENGLISH = {
	curriculumVitae: "Curriculum Vitae",
	personalInformation: "Personal information",
	profile: "Profile",
	workExperience: "Work experience",
	educationAndTraining: "Education and training",
	personalSkills: "Personal skills",
	onlineProfiles: "Online profiles",
	projects: "Projects",
	certificates: "Certificates",
	honoursAndAwards: "Honours and awards",
	publications: "Publications",
	volunteering: "Volunteering",
	interests: "Interests",
	references: "References",
	email: "Email",
	phone: "Phone",
	location: "Location",
	website: "Website",
	motherTongue: "Mother tongue",
	otherLanguages: "Other language(s)",
	language: "Language",
	level: "Level",
	levelsNote:
		"Levels: A1/A2 basic user · B1/B2 independent user · C1/C2 proficient user (Common European Framework of Reference for Languages).",
	digitalCompetence: "Digital competence",
	declaration: "Declaration",
	declarationText:
		"I declare that the information in this resume is true and complete. Europass-compatible layout by Agent4Jobs Resume; not an official Europass document.",
	date: "Date",
	signature: "Signature",
};

export type EuropassMessages = typeof ENGLISH;

/** The English source strings, as the catalog generator looks them up. */
export const EUROPASS_SOURCE_MESSAGES = Object.values(ENGLISH);

const catalogs: Record<string, Record<string, string>> = europassCatalog;

/** The template's fixed labels in `locale`, falling back to English string by string. */
export function europassMessages(locale: string): EuropassMessages {
	const catalog = Object.hasOwn(catalogs, locale) ? catalogs[locale] : undefined;
	return Object.fromEntries(
		Object.entries(ENGLISH).map(([key, english]) => [key, catalog?.[english] || english]),
	) as EuropassMessages;
}
