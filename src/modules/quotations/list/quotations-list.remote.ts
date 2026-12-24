/** The quotations list: its rows, its filters' counts and its customers. */
import type { SQL } from "drizzle-orm";

import { db } from "#lib/server/db/index.ts";
import { customer } from "#lib/server/db/schema.ts";
import {
	customerRecords,
	facetOptions,
	facetOptionsInput,
	planList,
} from "#lib/server/lists/index.ts";

import { query } from "../remote-functions.ts";
import { quotationsSql, stateSql, totalSql, withCustomer } from "../server/list-sql.ts";
import { quotation } from "../server/schema.ts";
import { type listStates, quotationsList } from "./quotations-list.ts";

/** A page of the quotations, each its last version, with its customer and total. */
export const getQuotationList = query(quotationsList.query, (input) =>
	planList(quotationsSql(), input).answer(
		withCustomer(
			db
				.select({
					id: quotation.id,
					number: quotation.number,
					title: quotation.title,
					// Never `replaced`: the list's scope leaves those out.
					state: stateSql() as SQL<(typeof listStates)[number]>,
					expires: quotation.expires,
					customer: { name: customer.name, code: customer.code },
					total: totalSql(),
				})
				.from(quotation)
				.$dynamic(),
		),
	),
);

/** How many quotations have each state, of those matching the search and the other filters. */
export const getQuotationFacets = query(quotationsList.where, async (where) =>
	planList(quotationsSql(), where).facets({ state: stateSql() }),
);

/** The customer filter's options, each with how many of the list's quotations it has. */
export const getQuotationCustomerOptions = query(facetOptionsInput(quotationsList), (input) =>
	facetOptions(quotationsSql(), input, "customer", customerRecords(), { by: customer.code }),
);
