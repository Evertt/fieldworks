<script lang="ts">
	import { untrack } from "svelte";

	import { getTenantModules } from "#lib/auth/session.remote.ts";
	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import type { List } from "#lib/components/data-table/list-definition.ts";
	import ListLayout from "#lib/components/data-table/list-layout.svelte";
	import {
		moduleRecordFilters,
		withModuleTableColumns,
	} from "#lib/components/data-table/module-table-columns.ts";
	import { createServerTable } from "#lib/components/data-table/server-table.svelte.ts";
	import { bulkContributions } from "#lib/extensions/contributions.gen.ts";
	import { loadContributions } from "#lib/extensions/define.ts";

	import { points } from "../extensions.ts";
	import { assignEngineer, changeStatus, deleteOrders } from "./bulk-actions.ts";
	import { orderColumns, type OrderRow } from "./columns.ts";
	import {
		getOrderCustomerOptions,
		getOrderEngineerOptions,
		getOrderEquipmentOptions,
		getOrderFacets,
		getOrderModuleOptions,
		getOrders,
	} from "./order-list.remote.ts";
	import type { ordersList } from "./orders-list.ts";
	import { setStatusCellQuery } from "./status-cell.svelte";

	// The table is created here rather than in the page because making the table sets context,
	// which Svelte doesn't allow after the page's `await`.
	let {
		list: given,
		orders,
		facets,
	}: {
		/** The orders list with the tenant's modules' columns (`extendList()`). */
		list: List<typeof ordersList.columns>;
		/**
		 * The first page of orders, as the URL says, how many match in all, and its groups when
		 * grouped: the table loads the next as it's scrolled.
		 */
		orders: Awaited<ReturnType<typeof getOrders>>;
		/** How many orders have each type, status and priority (and module column's value). */
		facets: Awaited<ReturnType<typeof getOrderFacets>>;
	} = $props();

	// The tenant's, which don't change while the page is open (switching organization reloads it).
	const list = untrack(() => given);

	const table = createServerTable({
		list,
		first: () => orders,
		fetch: getOrders,
		columns: withModuleTableColumns<OrderRow, ReturnType<typeof orderColumns>[number]>(
			orderColumns(),
			list.moduleColumns,
		),
		// Newest first: the default the server has too.
		initialState: { columnVisibility: { createdAt: false } },
	});

	refreshOnActivity(
		() => Promise.all([table.pages.refresh(), getOrderFacets(table.where()).refresh()]),
		{ types: ["order", ...list.moduleColumns.flatMap(({ follows }) => follows ?? [])] },
	);

	// The status cells change an order's status, showing it at once in the page of rows it's on.
	setStatusCellQuery((id) => table.pages.queryOf(id));

	// The tenant's modules add theirs (e.g. "Create invoice") before the delete.
	// One `await` (`loadContributions()` awaits the modules itself): see one-await-per-derived.spec.ts.
	const moduleActions = $derived(
		await loadContributions(bulkContributions, points.list.bulk, getTenantModules()),
	);
	const actions = $derived([
		assignEngineer,
		changeStatus,
		...moduleActions.flatMap(({ value }) => value ?? []),
		deleteOrders,
	]);
</script>

<ListLayout
	{table}
	{facets}
	{actions}
	searchLabel={m.orders_search()}
	emptyTitle={m.orders_empty()}
	filters={{
		...moduleRecordFilters(list.moduleColumns, getOrderModuleOptions),
		customer: { load: getOrderCustomerOptions, searchLabel: m.common_table_search_customers() },
		engineer: { load: getOrderEngineerOptions, searchLabel: m.common_table_search_engineers() },
		equipment: { load: getOrderEquipmentOptions, searchLabel: m.common_table_search_equipment() },
		scheduledFor: {
			presets: [
				"today",
				"tomorrow",
				"this-week",
				"next-week",
				"next-7-days",
				"this-month",
				"before-today",
				"from-today",
			],
		},
		createdAt: {
			presets: [
				"today",
				"yesterday",
				"this-week",
				"last-week",
				"last-7-days",
				"last-30-days",
				"this-month",
				"last-month",
			],
		},
		total: { min: 0 },
	}}
/>
