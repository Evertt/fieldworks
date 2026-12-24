/**
 * The office's search over the tenant's records of every kind: the core's here, and those of the
 * modules that are on (`searchSources`). Each kind is a `RecordSource`, as the lists' filters have
 * them, so each is scoped to the tenant by its own `scope`.
 */
import { and, sql } from "drizzle-orm";

import { engineerRecords, orderRecords, unitRecords } from "#lib/orders/server/index.ts";
import { customer } from "#lib/server/db/schema.ts";
import { collectNow } from "#lib/server/extensions.ts";
import { customerRecords, type RecordSource, searchMatch } from "#lib/server/lists/index.ts";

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
export interface SearchGroup extends Omit<SearchSource, "records"> {
	hits: SearchHit[];
	/** Whether there are more than it shows: the section's list has them. */
	more: boolean;
}

/** The core's kinds. Made per request: their scope is the request's tenant. */
const coreSources = (): SearchSource[] => [
	{
		section: "orders",
		subject: "order",
		records: orderRecords(),
	},
	{
		section: "customers",
		subject: "customer",
		records: {
			...customerRecords(),
			detail: sql`${customer.code} || ' · ' || ${customer.city}`,
			search: [
				customer.name,
				customer.code,
				customer.contactName,
				customer.email,
				customer.phone,
				customer.city,
			],
		},
	},
	{
		section: "equipment",
		subject: "equipment",
		records: unitRecords(),
	},
	{
		section: "engineers",
		subject: "engineer",
		records: engineerRecords(),
	},
];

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
	const { section, subject, records } = source;
	const found = (await records
		.from({
			value: sql<string | number>`${records.value}`,
			label: sql<string>`${records.label}`,
			detail: sql<string | null>`${records.detail ?? sql`null`}`,
			closeness: closeness(records, text),
		})
		.where(and(records.scope(), searchMatch(records.search, text)))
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
		more: found.length > LIMIT,
		closest: found[0]?.closeness ?? Infinity,
	};
}

/**
 * The tenant's records that hold every word of `text`, by kind, the kind with the closest match
 * first: a customer's name finds the customer before their orders. None for an empty search.
 */
export async function searchRecords(text: string): Promise<SearchGroup[]> {
	const wanted = text.trim();
	if (!wanted) return [];
	const sources = [...coreSources(), ...collectNow(searchSources, undefined).flat()];
	const found = await Promise.all(sources.map((source) => find(source, wanted)));
	return found
		.filter((group) => group.hits.length)
		.sort((a, b) => a.closest - b.closest)
		.map(({ section, subject, hits, more }) => ({ section, subject, hits, more }));
}
