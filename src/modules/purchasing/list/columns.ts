import { renderComponent } from "@tanstack/svelte-table";

import { withListColumns } from "#lib/components/data-table/list-definition.ts";
import { createAppColumnHelper } from "#lib/components/data-table/table.svelte.ts";

import { purchaseStatusDisplay } from "../display.ts";
import { purchaseStatuses } from "../model.ts";
import PurchaseLink from "./purchase-link.svelte";
import type { getPurchases } from "./purchases-list.remote.ts";
import { purchasesList } from "./purchases-list.ts";

type PurchaseRow = Awaited<ReturnType<typeof getPurchases>>["rows"][number];
const column = createAppColumnHelper<PurchaseRow>();

export const columns = withListColumns(purchasesList, {
	number: column.accessor("number", {
		cell: ({ getValue }) => renderComponent(PurchaseLink, { number: getValue() }),
		enableHiding: false,
		meta: { label: m.purchasing_number },
	}),
	supplier: column.accessor((row) => row.supplier.name, {
		id: "supplier",
		// By the supplier's id, e.g. `?supplier=3`.
		getGroupingValue: (row) => row.supplier.id,
		meta: { card: "plain", label: m.purchasing_supplier },
	}),
	reference: column.accessor("reference", {
		cell: ({ getValue }) => getValue() || "—",
		meta: { label: m.purchasing_reference },
	}),
	status: column.enum("status", {
		values: purchaseStatuses,
		display: purchaseStatusDisplay,
		sortByOrder: true,
		enableGlobalFilter: false,
		meta: { card: "corner", label: m.purchasing_status },
	}),
	expectedOn: column.accessor("expectedOn", {
		cell: ({ cell }) => renderComponent(cell.DateCell),
		enableGlobalFilter: false,
		meta: { label: m.purchasing_expected, none: m.purchasing_no_date },
	}),
	total: column.accessor("total", {
		cell: ({ cell }) => renderComponent(cell.CurrencyCell),
		enableGlobalFilter: false,
		meta: { money: true, label: m.purchasing_total, align: "end" },
	}),
});
