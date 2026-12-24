import {
	dateRange,
	defineList,
	id,
	moneyRange,
	oneOf,
	orNone,
} from "#lib/components/data-table/list-definition.ts";

import { purchaseStatuses } from "../model.ts";

/**
 * The purchase orders: the open ones (a draft, or on their way) unless the URL says otherwise, the
 * newest first. `?status=` alone is every order, e.g. `?status=received&expected=this-month`.
 */
export const purchasesList = defineList({
	columns: {
		number: { sort: true },
		supplier: { sort: true, group: true, filter: id },
		reference: { sort: true },
		status: { sort: true, group: true, filter: oneOf(purchaseStatuses) },
		expectedOn: { param: "expected", sort: true, filter: orNone(dateRange) },
		total: { sort: true, filter: moneyRange },
	},
	defaults: {
		sort: [{ id: "number", desc: true }],
		filters: { status: ["draft", "ordered"] },
	},
});
