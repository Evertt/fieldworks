import { resolve } from "$app/paths";
import { renderComponent } from "@tanstack/svelte-table";

import { withListColumns } from "#lib/components/data-table/list-definition.ts";
import RowActions from "#lib/components/data-table/row-actions.svelte";
import { createAppColumnHelper } from "#lib/components/data-table/table.svelte.ts";

import { stockLevel, stockLevels } from "../display.ts";
import { materialLabels } from "../labels.ts";
import { materialUnits } from "../model.ts";
import MaterialLink from "../ui/material-link.svelte";
import type { getMaterials } from "./material-list.remote.ts";
import { materialsList } from "./materials-list.ts";
import StockCell from "./stock-cell.svelte";

/** A row of the materials list, a page of which comes from the server (see `materialsList`). */
export type MaterialRow = Awaited<ReturnType<typeof getMaterials>>["rows"][number];

const column = createAppColumnHelper<MaterialRow>();

export const columns = withListColumns(materialsList, {
	select: column.select(),
	name: column.accessor("name", {
		cell: ({ row }) =>
			renderComponent(MaterialLink, { sku: row.original.sku, name: row.original.name }),
		enableHiding: false,
		meta: { label: m.materials_material },
	}),
	// Hidden, so the search finds materials by SKU too.
	sku: column.accessor("sku", {
		enableHiding: false,
		meta: { card: "plain", label: m.materials_sku },
	}),
	unit: column.enum("unit", {
		values: materialUnits,
		label: (unit) => materialLabels.label("materialUnit", unit),
		enableGlobalFilter: false,
		meta: { label: m.materials_unit },
	}),
	// In euros in the URL: `?price=..12.50`.
	unitPrice: column.accessor("unitPrice", {
		cell: ({ cell }) => renderComponent(cell.CurrencyCell),
		enableGlobalFilter: false,
		meta: { label: m.materials_unit_price, align: "end" },
	}),
	// `?quantity=..10`: at most 10 in stock.
	stock: column.accessor("stock", {
		cell: ({ row }) =>
			renderComponent(StockCell, { stock: row.original.stock, unit: row.original.unit }),
		enableGlobalFilter: false,
		meta: { label: m.materials_stock, align: "end" },
	}),
	// Not shown; the stock level filter filters on it, and the rows can be grouped by it.
	stockLevel: column.enum((row) => stockLevel(row.stock, row.unit), {
		id: "stockLevel",
		values: stockLevels,
		label: (level) => materialLabels.label("stockLevel", level),
		// From out of stock to in stock rather than alphabetically.
		sortByOrder: true,
		clickFilter: false,
		enableHiding: false,
		enableGlobalFilter: false,
		// `?stock=out,low`, e.g. from the dashboard.
		meta: { card: "corner", label: m.materials_stock_level },
	}),
	orderCount: column.accessor("orderCount", {
		cell: ({ cell }) => renderComponent(cell.NumberCell, { format: m.common_count_orders }),
		enableGlobalFilter: false,
		meta: { label: m.materials_used_on, align: "end" },
	}),
	actions: column.display({
		id: "actions",
		cell: ({ row }) =>
			renderComponent(RowActions, {
				label: row.original.sku,
				href: resolve("/(app)/(modules)/materials/[sku]", { sku: row.original.sku }),
				editHref: resolve("/(app)/(modules)/materials/[sku]/edit", { sku: row.original.sku }),
				copy: [
					{ label: m.materials_copy_sku(), value: row.original.sku },
					{ label: m.materials_copy_name(), value: row.original.name },
				],
			}),
	}),
});
