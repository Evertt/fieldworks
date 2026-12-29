import { afterEach, describe, expect, test } from "vite-plus/test";

import { labels as coreLabels } from "#lib/i18n/labels.gen.ts";
import {
	defineLabels,
	hasLabel,
	label,
	labelOptions,
	labelled,
	labelOrValue,
	withLabels,
} from "#lib/i18n/labels.ts";
import { m } from "#lib/paraglide/messages.js";
import { getLocale, type Locale, locales, overwriteGetLocale } from "#lib/paraglide/runtime.js";

const englishByDefault = getLocale;
const inLanguage = (locale: Locale) => overwriteGetLocale(() => locale);

afterEach(() => overwriteGetLocale(englishByDefault));

// Every generated map is checked against its enum by TypeScript. Check what users see for
// all of them here, including new modules and new kinds.
const moduleLabels = import.meta.glob<Record<string, Record<string, () => string>>>(
	"/src/modules/*/labels.gen.ts",
	{ eager: true, import: "labels" },
);

test.each(locales)("each kind's labels are distinct and non-empty in %s", (locale) => {
	inLanguage(locale);
	for (const [source, kinds] of Object.entries({ core: coreLabels, ...moduleLabels })) {
		for (const [kind, messages] of Object.entries(kinds)) {
			const texts = Object.values(messages).map((message) => message().trim());
			expect(texts, `${source} ${kind}`).not.toContain("");
			expect(texts, `${source} ${kind}`).toEqual([...new Set(texts)]);
		}
	}
});

describe("defineLabels", () => {
	const colours = defineLabels({ colour: { red: () => "Red", blue: () => "Blue" } });

	test("binds the functions to the kinds it's given", () => {
		expect(colours.label("colour", "red")).toBe("Red");
		expect(colours.hasLabel("colour", "green")).toBe(false);
		expect(colours.labelOrValue("colour", "green")).toBe("green");
		expect(colours.labelOptions("colour", ["blue"])).toEqual([{ value: "blue", label: "Blue" }]);
	});
});

test("a label is in the current language", () => {
	expect(label("orderStatus", "in_progress")).toBe("In progress");
	inLanguage("nl");
	expect(label("orderStatus", "in_progress")).toBe("In behandeling");
});

test("an unknown value is shown as it is", () => {
	expect(hasLabel("memberRole", "auditor")).toBe(false);
	expect(labelOrValue("memberRole", "auditor")).toBe("auditor");
	expect(labelOrValue("memberRole", "engineer")).toBe("Field engineer");
});

describe("made up front, e.g. at module scope", () => {
	const details = { low: { rank: 1 }, normal: { rank: 2 }, high: { rank: 3 }, urgent: { rank: 4 } };
	const priorities = withLabels("orderPriority", details);
	const options = labelOptions("orderPriority", ["urgent", "low"], details);

	test("withLabels keeps the details and translates the label when it's read", () => {
		expect(priorities.urgent).toEqual({ rank: 4, label: "Urgent" });
		inLanguage("nl");
		expect(priorities.urgent.label).toBe("Spoed");
	});

	test("labelled turns entries' messages into labels translated when read", () => {
		const shown = labelled({ urgent: { label: m.enum_order_priority_urgent, tone: "danger" } });
		expect(shown.urgent).toEqual({ tone: "danger", label: "Urgent" });
		inLanguage("nl");
		expect(shown.urgent.label).toBe("Spoed");
	});

	test("labelOptions lists the values in order, translated when read", () => {
		expect(options).toEqual([
			{ value: "urgent", rank: 4, label: "Urgent" },
			{ value: "low", rank: 1, label: "Low" },
		]);
		inLanguage("nl");
		expect(options.map((option) => option.label)).toEqual(["Spoed", "Laag"]);
	});
});
