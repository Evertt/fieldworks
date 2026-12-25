/**
 * The office's search over the tenant's records of every kind: the core's here, and those of the
 * modules that are on (`searchSources`). Each kind is a `RecordSource`, as the lists' filters have
 * them, so each is scoped to the tenant by its own `scope`, and to what the viewer may read of its
 * type by the access registry.
 */
import { and, sql } from "drizzle-orm";

import { searchedUrl } from "#lib/components/data-table/list-definition.ts";
import { customerSearch } from "#lib/customers/server/index.ts";
import { engineerSearch } from "#lib/engineers/server/index.ts";
import { equipmentSearch } from "#lib/equipment/server/index.ts";
import { orderSearch } from "#lib/orders/server/index.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import { collectNow } from "#lib/server/extensions.ts";
import { type RecordSource, searchMatch } from "#lib/server/lists/index.ts";

import { searchSources, type SearchSource } from "../extensions.ts";

/** How many records of a kind it shows. */
const LIMIT = 5;

export interface SearchHit {
	/** What its page is found by (`subjectHref()`): a number, a code, an id. */
	key: string;
	label: string;
	detail: string | null;
}

/** What it found of a kind (`SearchSource`). */
export interface SearchGroup extends Pick<SearchSource, "section" | "subject"> {
	hits: SearchHit[];
	/** The section's list of all it found (its URL's search), if there's more than this shows. */
	all: string | undefined;
}

/** The core's kinds. Made per request: their scope is the request's tenant. */
const coreSources = () => [orderSearch(), customerSearch(), equipmentSearch(), engineerSearch()];

/**
 * How well a record matches: its number or name is `text`, or ends with it (the last digits of a
 * number), or its name starts with it; then the rest.
 */
function closeness({ value, label }: RecordSource, text: string) {
	const is = (part: unknown) => sql`${part} = ${text} collate nocase`;
	return sql<number>`(case
		when ${is(value)} or ${is(label)} then 0
		when ${is(sql`substr(${value}, ${-text.length})`)} then 1
		when ${is(sql`substr(${label}, 1, ${text.length})`)} then 2
		else 3 end)`;
}

async function find(source: SearchSource, text: string) {
	const { section, subject, list, records } = source;
	const found = (await records
		.from({
			value: sql<string | number>`${records.value}`,
			label: sql<string>`${records.label}`,
			detail: sql<string | null>`${records.detail ?? sql`null`}`,
			closeness: closeness(records, text),
		})
		.where(and(await visibleOrNone(subject), records.scope(), searchMatch(records.search, text)))
		.orderBy(closeness(records, text), ...records.sort)
		.limit(LIMIT + 1)) as {
		value: string | number;
		label: string;
		detail: string | null;
		closeness: number;
	}[];
	return {
		section,
		subject,
		hits: found
			.slice(0, LIMIT)
			.map(({ value, label, detail }) => ({ key: String(value), label, detail })),
		all: found.length > LIMIT ? searchedUrl(list, text) : undefined,
		closest: found[0]?.closeness ?? Infinity,
	};
}

/** The same for a module's kind: none if it fails (logged), so the others are still found. */
const findOfModule = (source: SearchSource, text: string) =>
	find(source, text).catch((error: unknown) => {
		console.error(`The search failed for ${source.subject} (${source.section}):`, error);
		return undefined;
	});

/**
 * The tenant's records that hold every word of `text`, by kind, the kind with the closest match
 * first: a customer's name finds the customer before their orders. None for an empty search.
 */
export async function searchRecords(text: string): Promise<SearchGroup[]> {
	const wanted = text.trim();
	if (!wanted) return [];
	const found = await Promise.all([
		...coreSources().map((source) => find(source, wanted)),
		...collectNow(searchSources, undefined)
			.flat()
			.map((source) => findOfModule(source, wanted)),
	]);
	return found
		.filter((group) => group !== undefined)
		.filter((group) => group.hits.length)
		.sort((a, b) => a.closest - b.closest)
		.map(({ section, subject, hits, all }) => ({ section, subject, hits, all }));
}
