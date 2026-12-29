import { afterEach, expect, test } from "vite-plus/test";

import { getLocale, type Locale, overwriteGetLocale } from "#lib/paraglide/runtime.js";
import { materialLabels } from "#modules/materials/labels.ts";

const englishByDefault = getLocale;
const inLanguage = (locale: Locale) => overwriteGetLocale(() => locale);

afterEach(() => overwriteGetLocale(englishByDefault));

test("labels are in the current language", () => {
	expect(materialLabels.label("materialUnitSymbol", "pcs")).toBe("pcs");
	inLanguage("nl");
	expect(materialLabels.label("materialUnitSymbol", "pcs")).toBe("st.");
});
