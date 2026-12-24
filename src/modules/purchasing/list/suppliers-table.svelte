<script lang="ts">
	import ListLayout from "#lib/components/data-table/list-layout.svelte";
	import { createClientTable } from "#lib/components/data-table/table.svelte.ts";

	import { columns, type SupplierRow } from "./supplier-columns.ts";
	import { suppliersList } from "./suppliers-list.ts";

	// Made here rather than in the page, whose `await` comes before a table's context may be set.
	let { suppliers }: { suppliers: SupplierRow[] } = $props();

	const table = createClientTable({ list: suppliersList, data: () => suppliers, columns });
</script>

<ListLayout
	{table}
	searchLabel={m.purchasing_search_suppliers()}
	emptyTitle={m.purchasing_suppliers_none()}
/>
