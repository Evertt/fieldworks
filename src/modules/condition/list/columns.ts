import { renderComponent } from "@tanstack/svelte-table";

import { withListColumns } from "#lib/components/data-table/list-definition.ts";
import { customerCode } from "#lib/components/data-table/sheet.ts";
import { createAppColumnHelper } from "#lib/components/data-table/table.svelte.ts";
import TwoLineCell from "#lib/components/data-table/two-line-cell.svelte";
import { CustomerLink } from "#lib/customers/components.ts";
import { EquipmentLink } from "#lib/equipment/components.ts";
import { unitTitle } from "#lib/equipment/index.ts";

import { unitStatusDisplay } from "../display.ts";
import { type Concern, unitStatuses } from "../model.ts";
import ScoreBadge from "../ui/score-badge.svelte";
import StatusBadge from "../ui/status-badge.svelte";
import type { getConditionUnits } from "./units-list.remote.ts";
import { conditionList } from "./units-list.ts";

/** A row of the Connect page's list, a page of which comes from the server (see `conditionList`). */
type ConditionRow = Awaited<ReturnType<typeof getConditionUnits>>["rows"][number];

const column = createAppColumnHelper<ConditionRow>();

export const columns = withListColumns(conditionList, {
	component: column.accessor((row) => row.component?.name ?? null, {
		id: "component",
		cell: ({ row }) => {
			const part = row.original.component;
			return part
				? renderComponent(TwoLineCell, {
						primary: part.name,
						secondary: [part.number, part.sku && m.condition_component_article({ sku: part.sku })]
							.filter(Boolean)
							.join(" · "),
					})
				: // A unit without components: its own row, as a whole.
					renderComponent(TwoLineCell, {
						primary: null,
						fallback: m.condition_component_whole_unit(),
					});
		},
		enableHiding: false,
		meta: {
			label: m.condition_column_component,
			none: m.condition_component_whole_unit,
			sheet: [
				{
					label: m.condition_sheet_component_number,
					value: (row: ConditionRow) => row.component?.number,
				},
				{ label: m.condition_field_article, value: (row: ConditionRow) => row.component?.sku },
			],
		},
	}),
	unit: column.accessor((row) => unitTitle(row), {
		id: "unit",
		cell: ({ getValue, row }) =>
			renderComponent(EquipmentLink, {
				serialNumber: row.original.serialNumber,
				label: getValue(),
				secondary: [row.original.location?.name, row.original.site].filter(Boolean).join(" · "),
			}),
		enableHiding: false,
		meta: {
			card: "plain",
			label: m.condition_column_unit,
			sheet: [
				{ label: m.equipment_column_serial_number, value: (row: ConditionRow) => row.serialNumber },
				{ label: m.equipment_column_site, value: (row: ConditionRow) => row.site },
				{ label: m.equipment_column_location, value: (row: ConditionRow) => row.location?.name },
			],
		},
	}),
	customer: column.accessor((row) => row.customer.name, {
		id: "customer",
		cell: ({ row }) =>
			renderComponent(CustomerLink, {
				name: row.original.customer.name,
				code: row.original.customer.code,
			}),
		// By the customer's code, e.g. `?customer=RIE-001`.
		getGroupingValue: (row) => row.customer.code,
		meta: { sheet: [customerCode], card: "plain", label: m.condition_column_customer },
	}),
	condition: column.accessor("score", {
		id: "condition",
		cell: ({ getValue }) => renderComponent(ScoreBadge, { score: getValue() }),
		sortUndefined: "last",
		enableGlobalFilter: false,
		// By its band, e.g. `?condition=low,fair`.
		getGroupingValue: (row) => row.band,
		meta: { label: m.condition_column_condition },
	}),
	lastService: column.accessor("lastService", {
		cell: ({ cell }) => renderComponent(cell.DateCell),
		enableGlobalFilter: false,
		meta: { label: m.condition_column_last_service },
	}),
	nextDue: column.accessor("nextDue", {
		cell: ({ cell }) => renderComponent(cell.DateCell),
		enableGlobalFilter: false,
		meta: { label: m.condition_column_next_due },
	}),
	status: column.enum("status", {
		values: unitStatuses,
		display: unitStatusDisplay,
		// With the mark of what a planned unit's condition asks for.
		cell: ({ getValue, row }) =>
			renderComponent(StatusBadge, {
				status: getValue()!,
				concern: row.original.concern as Concern,
			}),
		enableGlobalFilter: false,
		meta: { card: "corner", label: m.condition_column_status },
	}),
	advice: column.accessor("advice", {
		cell: ({ getValue }) => getValue() ?? "",
		enableGlobalFilter: false,
		meta: { label: m.condition_column_advice },
	}),
});
