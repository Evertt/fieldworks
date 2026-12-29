import { afterEach, expect, test } from "vite-plus/test";

import { getLocale, type Locale, overwriteGetLocale } from "#lib/paraglide/runtime.js";
import { contractLabels } from "#modules/contracts/labels.ts";

const englishByDefault = getLocale;
const inLanguage = (locale: Locale) => overwriteGetLocale(() => locale);

afterEach(() => overwriteGetLocale(englishByDefault));

test("labels are in the current language", () => {
	expect(contractLabels.label("slaState", "at_risk")).toBe("At risk");
	inLanguage("nl");
	expect(contractLabels.label("slaState", "at_risk")).toBe("Risico");
});
