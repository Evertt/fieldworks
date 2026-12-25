/** The quotations list in SQL (see `../list/quotations-list.ts`), shared by its queries. */
import { and, desc, lt, ne, sql } from "drizzle-orm";
import type { SQLiteSelect } from "drizzle-orm/sqlite-core";

import { currentDay } from "#lib/dates.ts";
import type { SearchSource } from "#lib/search/extensions.ts";
import { lineAmountSql } from "#lib/server/amounts.ts";
import { inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { customer } from "#lib/server/db/schema.ts";
import {
	between,
	inDays,
	listRecords,
	type ListSql,
	nocase,
	rank,
} from "#lib/server/lists/index.ts";
import { inServerZone } from "#lib/server/time-zone.ts";

import { listStates, quotationsList } from "../list/quotations-list.ts";
import type { states } from "../model.ts";
import { quotation as q } from "./schema.ts";

/** Whether a version's last day has passed. */
const pastExpiry = () => lt(q.expires, inServerZone(currentDay));

/** A version's state, `expired` for one sent whose last day has passed. */
export const stateSql = () =>
	sql<
		(typeof states)[number] | "expired"
	>`case when ${q.state} = 'sent' and ${pastExpiry()} then 'expired' else ${q.state} end`;

/**
 * What a version comes to with VAT, in cents: `totals()` (`../model.ts`) in SQL, to sort and filter
 * by. The lines are JSON: each line's amount less the discount, plus its VAT, each rounded; an
 * optional line only if the customer chose it.
 */
export const totalSql = () => {
	const amount = lineAmountSql(sql`line.value ->> 'quantity'`, sql`line.value ->> 'unitPrice'`);
	return sql<number>`(select coalesce(sum(net + round(net * vat / 100)), 0) from (
		select gross - round(gross * ${q.discount} / 100) as net, vat from (
			select ${amount} as gross, line.value ->> 'vat' as vat
			from json_each(${q.lines}) as line
			where not (line.value ->> 'optional')
				or line.key in (select value from json_each(${q.selected}))
		)
	))`.mapWith(Number);
};

/** The list's joins: the quotation's customer. */
export const withCustomer = <T extends SQLiteSelect>(query: T) =>
	query.innerJoin(...tenantJoin(customer, q.customerId));

/** The list's columns in SQL. Call it for each request: the tenant and today are the request's. */
export const quotationsSql = (): ListSql<typeof quotationsList.columns> => {
	const [state, total] = [stateSql(), totalSql()];
	return {
		list: quotationsList,
		from: (fields) => withCustomer(db.select(fields).from(q).$dynamic()),
		columns: {
			number: { sort: q.number },
			title: { sort: nocase(q.title) },
			customer: {
				sort: nocase(customer.name),
				filter: (codes) => inList(customer.code, codes),
				group: customer.code,
			},
			state: {
				sort: rank(state, listStates),
				filter: (values) => inList(state, values),
				group: state,
			},
			expires: { sort: q.expires, filter: (ranges) => inDays(q.expires, ranges) },
			total: { sort: total, filter: (ranges) => between(total, ranges) },
		},
		search: [q.number, q.title, customer.name, customer.code],
		id: q.id,
		// A version that was replaced is on its quotation's page only.
		scope: () => and(inTenant(q), ne(q.state, "replaced"))!,
	};
};

/** The quotations, newest first in the office's search. */
export const quotationSearch = (): SearchSource => ({
	section: "quotations",
	subject: "quotation",
	list: quotationsList,
	records: listRecords(quotationsSql(), {
		value: q.number,
		label: q.number,
		detail: sql`${customer.name} || ' · ' || ${q.title}`,
		sort: [desc(q.createdAt), desc(q.id)],
	}),
});
