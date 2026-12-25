/** The purchase orders' list in SQL (see `../list/purchases-list.ts`), shared by its queries. */
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { SQLiteSelect } from "drizzle-orm/sqlite-core";

import type { SearchSource } from "#lib/search/extensions.ts";
import { lineAmountSql } from "#lib/server/amounts.ts";
import { inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import {
	between,
	inDays,
	listRecords,
	type ListSql,
	nocase,
	parseIds,
	rank,
	type RecordSource,
} from "#lib/server/lists/index.ts";

import { purchasesList } from "../list/purchases-list.ts";
import { purchaseStatuses } from "../model.ts";
import { purchaseLine, purchaseOrder, supplier } from "./schema.ts";

/** The list's joins: the order's supplier, for the rows, the counts and the totals alike. */
export const withSupplier = <T extends SQLiteSelect>(query: T) =>
	query.innerJoin(...tenantJoin(supplier, purchaseOrder.supplierId));

/** What an order costs, in cents: its lines' amounts, each rounded, added up. */
export const purchaseTotal = () =>
	sql<number>`(select coalesce(sum(${lineAmountSql(purchaseLine.quantity, purchaseLine.unitCost)}), 0) from ${purchaseLine} where ${and(
		inTenant(purchaseLine),
		eq(purchaseLine.purchaseOrderId, purchaseOrder.id),
	)})`.mapWith(Number);

/** The list's columns in SQL. Call it for each request: `inTenant()` reads the request. */
export const purchasesSql = (): ListSql<typeof purchasesList.columns> => {
	const total = purchaseTotal();
	return {
		list: purchasesList,
		from: (fields) => withSupplier(db.select(fields).from(purchaseOrder).$dynamic()),
		columns: {
			number: { sort: purchaseOrder.number },
			supplier: {
				sort: nocase(supplier.name),
				filter: (ids) => inList(purchaseOrder.supplierId, ids),
				group: purchaseOrder.supplierId,
			},
			reference: { sort: nocase(purchaseOrder.reference), nullsLast: true },
			// From draft to received rather than alphabetically.
			status: {
				sort: rank(purchaseOrder.status, purchaseStatuses),
				filter: (statuses) => inList(purchaseOrder.status, statuses),
				group: purchaseOrder.status,
			},
			expectedOn: {
				sort: purchaseOrder.expectedOn,
				nullsLast: true,
				filter: (ranges) => inDays(purchaseOrder.expectedOn, ranges),
			},
			total: { sort: total, filter: (ranges) => between(total, ranges) },
		},
		search: [purchaseOrder.number, supplier.name, purchaseOrder.reference],
		id: purchaseOrder.id,
		scope: () => inTenant(purchaseOrder),
	};
};

/** The suppliers, for the list's supplier filter. */
export const supplierRecords = (): RecordSource => ({
	from: (fields) => db.select(fields).from(supplier).$dynamic(),
	scope: () => inTenant(supplier),
	value: supplier.id,
	label: supplier.name,
	search: [supplier.name],
	sort: [nocase(supplier.name), asc(supplier.id)],
	parse: parseIds,
});

/** The purchase orders, newest first in the office's search. */
export const purchaseSearch = (): SearchSource => ({
	section: "purchasing",
	subject: "purchase_order",
	list: purchasesList,
	records: listRecords(purchasesSql(), {
		value: purchaseOrder.number,
		label: purchaseOrder.number,
		detail: supplier.name,
		sort: [desc(purchaseOrder.id)],
	}),
});
