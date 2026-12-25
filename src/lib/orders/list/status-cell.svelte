<!--
	@component
	An order's status in the orders table, with the badges the tenant's modules put on it. The
	status is a select that looks like its badge (see `BadgeSelect`), offering the statuses the
	order can be given by hand (`statusChoices()`; none for an invoiced order). Its arrow opens
	the list; clicking the rest of the badge filters the table by the status (see
	`cell-filter.svelte.ts`), and so does an invoiced order's badge. A change shows at once, and goes through the same path as the order form's
	(`setOrderStatus`), so the modules may refuse it (e.g. for a shortage of stock): then a toast
	says why, and the badge goes back. The table's rows and its filters' counts refresh with it.

	It needs the query of the page of rows its order was loaded with, which the table gives it with
	`setStatusCellQuery()`.
-->
<script lang="ts" module>
	import { createContext } from "svelte";

	import type { getOrders as GetOrders } from "./order-list.remote.ts";

	const [getQuery, setQuery] = createContext<(id: number) => Parameters<typeof GetOrders>[0]>();

	/**
	 * Gives the status cells the query of the page of rows an order was loaded with (as the table
	 * called `getOrders()` with it), as a function read when a status changes.
	 */
	export const setStatusCellQuery = setQuery;
</script>

<script lang="ts">
	import { cellFilter } from "#lib/components/data-table/cell-filter.svelte.ts";
	import type { OrderStatus } from "#lib/models.ts";

	import { changeOrderStatus } from "../change-status.ts";
	import { orderStatusDisplay } from "../display.ts";
	import type { OrderTag } from "../extensions.ts";
	import OrderTags from "../ui/order-tags.svelte";
	import StatusSelect from "../ui/status-select.svelte";
	import { getOrderFacets, getOrders } from "./order-list.remote.ts";

	let {
		id,
		number,
		status,
		tags,
		fixed = false,
	}: {
		id: number;
		number: string;
		status: OrderStatus;
		tags: OrderTag[];
		/** Shows the status as a plain badge. */
		fixed?: boolean;
	} = $props();

	const query = getQuery();
	// Clicking the badge filters the table by the status; its arrow changes it.
	const filter = cellFilter(() => ({ value: status, label: orderStatusDisplay[status].label }));

	const change = (to: OrderStatus) =>
		changeOrderStatus({ id, number, status }, to, {
			updates: [
				getOrders(query(id)).withOverride((current) => ({
					...current,
					rows: current.rows.map((row) => (row.id === id ? { ...row, status: to } : row)),
				})),
				getOrderFacets,
			],
			undone: () => [getOrders, getOrderFacets],
		});
</script>

<div class="flex flex-wrap items-center gap-1">
	<StatusSelect {number} {status} {fixed} onchange={change} filter={fixed ? undefined : filter} />
	<OrderTags {tags} />
</div>
