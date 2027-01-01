import { t } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { buttonVariants } from "@reactive-resume/ui/components/button";
import { Icon } from "@reactive-resume/ui/components/icon";
import { getLanguageName } from "@reactive-resume/utils/locale";
import { cn } from "@reactive-resume/utils/style";
import { LocaleCombobox } from "./combobox";

type LanguagePickerProps = {
	/** `label` is the public header form, `icon` for narrow bars, `row` for the dashboard sidebar. */
	variant?: "label" | "icon" | "row";
	className?: string;
};

/**
 * The site language picker first shown on Templates and the ATS checker, reused on every page except the
 * homepage. It changes the interface language only: resume content keeps its own saved language.
 */
export function LanguagePicker({ variant = "label", className }: LanguagePickerProps) {
	const { i18n } = useLingui();
	const language = getLanguageName(i18n.locale, i18n.locale, false);

	return (
		<LocaleCombobox
			render={(props) => (
				<button
					{...props}
					type="button"
					aria-label={t`Language: ${language}`}
					className={cn(
						buttonVariants({ variant: "ghost" }),
						variant === "icon" && "size-10 shrink-0 px-0",
						variant === "row" && "h-10 w-full justify-start px-2.5 text-sm font-medium text-ink-2 hover:text-ink",
						className,
					)}
				>
					<Icon name="translate" />
					{variant !== "icon" && <span className={variant === "label" ? "max-sm:sr-only" : undefined}>{language}</span>}
				</button>
			)}
		/>
	);
}
