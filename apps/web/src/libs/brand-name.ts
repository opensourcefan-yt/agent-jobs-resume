import { t } from "@lingui/core/macro";

/**
 * Brand name through the language files, never fixed text in components.
 * The msgid stays the original upstream name; every locale's msgstr carries the current brand.
 */
export const getBrandName = () => t`Reactive Resume`;
