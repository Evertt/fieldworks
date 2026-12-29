import { afterEach, expect, test } from "vite-plus/test";

import { getLocale, type Locale, overwriteGetLocale } from "#lib/paraglide/runtime.js";
import { invoicesLabels } from "#modules/invoices/labels.ts";

const englishByDefault = getLocale;
const inLanguage = (locale: Locale) => overwriteGetLocale(() => locale);

afterEach(() => overwriteGetLocale(englishByDefault));

test("labels make options and displays in the current language", () => {
	const details = { draft: { rank: 1 }, sent: { rank: 2 } };
	const options = invoicesLabels.labelOptions("invoiceState", ["sent", "draft"], details);
	const states = invoicesLabels.withLabels("invoiceState", {
		...details,
		overdue: { rank: 3 },
		paid: { rank: 4 },
		void: { rank: 5 },
	});
	expect(options.map((option) => option.value)).toEqual(["sent", "draft"]);
	expect(states.sent).toEqual({ rank: 2, label: "Sent" });
	inLanguage("nl");
	expect(states.sent.label).toBe("Verzonden");
	expect(options[0].label).toBe("Verzonden");
});
