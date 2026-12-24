<script lang="ts">
	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import ListLayout from "#lib/components/data-table/list-layout.svelte";
	import { createServerTable } from "#lib/components/data-table/server-table.svelte.ts";

	import { columns } from "./columns.ts";
	import {
		getQuotationCustomerOptions,
		getQuotationFacets,
		getQuotationList,
	} from "./quotations-list.remote.ts";
	import { quotationsList } from "./quotations-list.ts";

	// The table is created here rather than in the page because making the table sets context,
	// which Svelte doesn't allow after the page's `await`.
	let {
		quotations,
		facets,
	}: {
		/** The first page of quotations, as the URL says, and how many match in all. */
		quotations: Awaited<ReturnType<typeof getQuotationList>>;
		/** How many quotations have each state. */
		facets: Awaited<ReturnType<typeof getQuotationFacets>>;
	} = $props();

	const table = createServerTable({
		list: quotationsList,
		first: () => quotations,
		fetch: getQuotationList,
		columns,
	});

	refreshOnActivity(
		() => Promise.all([table.pages.refresh(), getQuotationFacets(table.where()).refresh()]),
		{ types: ["quotation", "customer"] },
	);
</script>

<ListLayout
	{table}
	{facets}
	searchLabel={m.quotations_search()}
	emptyTitle={m.quotations_empty()}
	filters={{
		customer: {
			load: getQuotationCustomerOptions,
			searchLabel: m.common_table_search_customers(),
		},
		expires: { presets: ["before-today", "from-today", "this-week", "this-month"] },
		total: { min: 0 },
	}}
/>
