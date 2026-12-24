<script lang="ts">
	import ListLayout from "#lib/components/data-table/list-layout.svelte";
	import { customerFacets } from "#lib/components/data-table/record-facets.ts";
	import { createClientTable } from "#lib/components/data-table/table.svelte.ts";

	import { columns, type Row } from "./columns.ts";
	import { quotationsList } from "./quotations-list.ts";
	let { items }: { items: Row[] } = $props();
	const table = createClientTable({ list: quotationsList, data: () => items, columns });
</script>

<ListLayout
	{table}
	searchLabel={m.quotations_search()}
	emptyTitle={m.quotations_empty()}
	filters={{
		customer: { options: customerFacets(table.table) },
		expires: { presets: ["before-today", "from-today", "this-week", "this-month"] },
	}}
/>
