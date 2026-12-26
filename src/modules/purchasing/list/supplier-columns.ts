import { renderComponent } from "@tanstack/svelte-table";

import { withListColumns } from "#lib/components/data-table/list-definition.ts";
import { createAppColumnHelper } from "#lib/components/data-table/table.svelte.ts";
import TwoLineCell from "#lib/components/data-table/two-line-cell.svelte";

import type { getSuppliers } from "../purchasing.remote.ts";
import SupplierDialog from "../supplier-dialog.svelte";
import ContactLink from "./contact-link.svelte";
import { suppliersList } from "./suppliers-list.ts";

export type SupplierRow = Awaited<ReturnType<typeof getSuppliers>>[number];
const column = createAppColumnHelper<SupplierRow>();

export const columns = withListColumns(suppliersList, {
	name: column.accessor("name", {
		cell: ({ row }) =>
			renderComponent(TwoLineCell, {
				primary: row.original.name,
				secondary: row.original.city ?? "",
			}),
		enableHiding: false,
		meta: {
			label: m.purchasing_supplier_name,
			sheet: [{ label: m.purchasing_city, value: (row: SupplierRow) => row.city }],
		},
	}),
	contactName: column.accessor("contactName", {
		cell: ({ getValue }) => getValue() || "—",
		meta: { card: "plain", label: m.purchasing_contact },
	}),
	email: column.accessor("email", {
		cell: ({ getValue }) => renderComponent(ContactLink, { scheme: "mailto", value: getValue() }),
		meta: { label: m.purchasing_email },
	}),
	phone: column.accessor("phone", {
		cell: ({ getValue }) => renderComponent(ContactLink, { scheme: "tel", value: getValue() }),
		meta: { card: "plain", label: m.purchasing_phone },
	}),
	orders: column.accessor("orders", {
		cell: ({ cell }) => renderComponent(cell.NumberCell),
		enableGlobalFilter: false,
		meta: { label: m.purchasing_orders_count, align: "end" },
	}),
	actions: column.display({
		id: "actions",
		cell: ({ row }) => renderComponent(SupplierDialog, { supplier: row.original }),
	}),
});
