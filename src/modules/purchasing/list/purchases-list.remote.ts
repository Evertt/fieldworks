/** The purchase orders' list: its rows, its filters' counts and its suppliers. */
import { db } from "#lib/server/db/index.ts";
import { facetOptions, facetOptionsInput, planList } from "#lib/server/lists/index.ts";

import { query } from "../remote-functions.ts";
import { purchasesSql, purchaseTotal, supplierRecords, withSupplier } from "../server/list-sql.ts";
import { purchaseOrder, supplier } from "../server/schema.ts";
import { purchasesList } from "./purchases-list.ts";

/** A page of the purchase orders with their supplier and what they cost, and how many match. */
export const getPurchases = query(purchasesList.query, (input) =>
	planList(purchasesSql(), input).answer(
		withSupplier(
			db
				.select({
					id: purchaseOrder.id,
					number: purchaseOrder.number,
					status: purchaseOrder.status,
					expectedOn: purchaseOrder.expectedOn,
					reference: purchaseOrder.reference,
					supplier: { id: supplier.id, name: supplier.name },
					total: purchaseTotal(),
				})
				.from(purchaseOrder)
				.$dynamic(),
		),
	),
);

/** How many orders have each status, of those matching the search and the other filters. */
export const getPurchaseFacets = query(purchasesList.where, async (where) =>
	planList(purchasesSql(), where).facets({ status: purchaseOrder.status }),
);

/** The supplier filter's options, each with how many of the list's orders it has. */
export const getPurchaseSupplierOptions = query(facetOptionsInput(purchasesList), (input) =>
	facetOptions(purchasesSql(), input, "supplier", supplierRecords(), {
		by: purchaseOrder.supplierId,
	}),
);
