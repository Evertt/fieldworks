<script lang="ts">
	import { goto } from "$app/navigation";
	import { resolve } from "$app/paths";
	import type { RouteParams } from "$app/types";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import { listQueries } from "#lib/components/data-table/server-table.svelte.ts";
	import PageHeader from "#lib/components/page-header.svelte";
	import {
		getPurchaseFacets,
		getPurchases,
	} from "#modules/purchasing/list/purchases-list.remote.ts";
	import { purchasesList } from "#modules/purchasing/list/purchases-list.ts";
	import PurchasesTable from "#modules/purchasing/list/purchases-table.svelte";
	import PurchaseDialog from "#modules/purchasing/purchase-dialog.svelte";
	import { getToReorder } from "#modules/purchasing/purchasing.remote.ts";
	import ReorderCard from "#modules/purchasing/reorder-card.svelte";

	const _props: { params: RouteParams<"/(app)/(modules)/purchasing"> } = $props();

	const purchases = listQueries(() => purchasesList, getPurchases, getPurchaseFacets);

	refreshOnActivity(() => getToReorder().refresh(), {
		types: ["purchase_order", "supplier", "material"],
	});

	const open = (number: string) =>
		goto(resolve("/(app)/(modules)/purchasing/[number]", { number }));
</script>

<PageHeader title={m.purchasing_title()} description={m.purchasing_description()}>
	{#snippet actions()}
		<Button variant="outline" href={resolve("/(app)/(modules)/purchasing/sales")}>
			{m.purchasing_sales()}
		</Button>
		<Button variant="outline" href={resolve("/(app)/(modules)/purchasing/suppliers")}>
			{m.purchasing_suppliers()}
		</Button>
		<PurchaseDialog label={m.purchasing_new()} onsaved={open} />
	{/snippet}
</PageHeader>

<ReorderCard onsaved={open} />

<PurchasesTable purchases={await purchases.rows} facets={await purchases.facets} />
