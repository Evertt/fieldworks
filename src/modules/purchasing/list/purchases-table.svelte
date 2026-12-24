<script lang="ts">
	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import ListLayout from "#lib/components/data-table/list-layout.svelte";
	import { createServerTable } from "#lib/components/data-table/server-table.svelte.ts";

	import { columns } from "./columns.ts";
	import {
		getPurchaseFacets,
		getPurchases,
		getPurchaseSupplierOptions,
	} from "./purchases-list.remote.ts";
	import { purchasesList } from "./purchases-list.ts";

	// The table is created here rather than in the page because making the table sets context,
	// which Svelte doesn't allow after the page's `await`.
	let {
		purchases,
		facets,
	}: {
		/** The first page of orders, as the URL says, and how many match in all. */
		purchases: Awaited<ReturnType<typeof getPurchases>>;
		/** How many orders have each status. */
		facets: Awaited<ReturnType<typeof getPurchaseFacets>>;
	} = $props();

	const table = createServerTable({
		list: purchasesList,
		first: () => purchases,
		fetch: getPurchases,
		columns,
		initialState: { columnVisibility: { reference: false } },
	});

	refreshOnActivity(
		() => Promise.all([table.pages.refresh(), getPurchaseFacets(table.where()).refresh()]),
		{ types: ["purchase_order", "supplier"] },
	);
</script>

<ListLayout
	{table}
	{facets}
	searchLabel={m.purchasing_search()}
	emptyTitle={m.purchasing_none()}
	filters={{
		supplier: { load: getPurchaseSupplierOptions, searchLabel: m.purchasing_search_suppliers() },
		expectedOn: { presets: ["before-today", "from-today", "this-week", "this-month"] },
		total: { min: 0 },
	}}
/>
