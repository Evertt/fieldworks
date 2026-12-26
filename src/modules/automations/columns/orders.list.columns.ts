/**
 * The automations module's column in the orders list (`orders.list`, `#lib/orders/extensions.ts`):
 * the tenant's own status each order has now, sorted in the tenant's order of them and filtered by
 * any of them, or none. Its SQL is in `../server/columns/`.
 */
import { id, orNone } from "#lib/components/data-table/list-definition.ts";
import { listColumn } from "#lib/components/data-table/module-columns.ts";

import type { StatusTone } from "../model.ts";
import StatusCell from "../ui/status-cell.svelte";

/** An order's own status, as the column shows it; none without one. */
export type OwnStatus = { name: string; tone: StatusTone } | null;

export const ownStatus = listColumn<OwnStatus, number | null>({
	id: "automations.status",
	param: "own-status",
	label: m.automations_column_status,
	sort: true,
	filter: orNone(id),
	none: m.automations_no_status,
	searchLabel: m.automations_search_statuses,
	follows: ["progress_status"],
	cell: StatusCell,
	sheet: ({ name }) => name,
});

export default [ownStatus];
