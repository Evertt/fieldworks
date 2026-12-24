<script lang="ts">
	import type { RouteParams } from "$app/types";

	import { listQueries } from "#lib/components/data-table/server-table.svelte.ts";
	import PageHeader from "#lib/components/page-header.svelte";
	import Edit from "#modules/quotations/edit.svelte";
	import {
		getQuotationFacets,
		getQuotationList,
	} from "#modules/quotations/list/quotations-list.remote.ts";
	import { quotationsList } from "#modules/quotations/list/quotations-list.ts";
	import QuotationsTable from "#modules/quotations/list/quotations-table.svelte";
	const _props: { params: RouteParams<"/(app)/(modules)/quotations"> } = $props();
	const quotations = listQueries(() => quotationsList, getQuotationList, getQuotationFacets);
</script>

<div class="print:hidden">
	<PageHeader title={m.quotations_title()} description={m.quotations_intro()}>
		{#snippet actions()}<Edit />{/snippet}
	</PageHeader>
</div>
<QuotationsTable quotations={await quotations.rows} facets={await quotations.facets} />
