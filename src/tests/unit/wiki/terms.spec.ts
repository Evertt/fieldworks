/**
 * The wiki's explained words (`#wiki/terms.ts`) point at things that exist: their pages, their files
 * and their tables, and every term a text of the wiki's messages names (`[[gate|the gate]]`), which
 * must be the same ones in both languages, so a translation doesn't lose a link.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "vite-plus/test";

import { pageBySlug } from "#wiki/pages.ts";
import { termParts } from "#wiki/term-parts.ts";
import { type TermInfo, terms } from "#wiki/terms.ts";
import { tables } from "#wiki/widgets/data-model/data-model.ts";

const root = join(import.meta.dirname, "../../../..");
const entries = Object.entries(terms) as [string, TermInfo][];

const messages = (locale: string) =>
	Object.entries(
		JSON.parse(readFileSync(join(root, `messages/${locale}/wiki.json`), "utf8")) as Record<
			string,
			unknown
		>,
	).filter((entry): entry is [string, string] => typeof entry[1] === "string");

const termsIn = (text: string) => termParts(text).flatMap((part) => part.term ?? []);

test("a text falls into its plain pieces and its terms", () => {
	expect(termParts("Ask [[gate|the gate]] first.")).toEqual([
		{ text: "Ask " },
		{ text: "the gate", term: "gate" },
		{ text: " first." },
	]);
	expect(termParts("Nothing here")).toEqual([{ text: "Nothing here" }]);
});

test("a term's pages, files and tables exist", () => {
	const missing = entries.flatMap(([id, term]) => [
		...(term.pages ?? []).filter((slug) => !pageBySlug(slug)).map((slug) => `${id}: page ${slug}`),
		...(term.source && !existsSync(join(root, term.source)) ? [`${id}: file ${term.source}`] : []),
		...(term.tables ?? []).filter((name) => !(name in tables)).map((name) => `${id}: ${name}`),
	]);
	expect(missing).toEqual([]);
});

describe.each(["en", "nl"])("the texts in %s", (locale) => {
	test("name only terms that exist, each with its words", () => {
		const wrong = messages(locale).flatMap(([key, text]) => [
			...termsIn(text)
				.filter((id) => !(id in terms))
				.map((id) => `${key}: ${id}`),
			...(termParts(text).some((part) => !part.term && /\[\[|\]\]/.test(part.text))
				? [`${key}: a term without its words`]
				: []),
		]);
		expect(wrong).toEqual([]);
	});
});

test("a text names the same terms in both languages", () => {
	const dutch = new Map(messages("nl"));
	const different = messages("en")
		.filter(
			([key, text]) =>
				termsIn(text).toSorted().join() !==
				termsIn(dutch.get(key) ?? "")
					.toSorted()
					.join(),
		)
		.map(([key]) => key);
	expect(different).toEqual([]);
});
