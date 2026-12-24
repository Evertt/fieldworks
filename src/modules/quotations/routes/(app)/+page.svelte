<script lang="ts">
	import type { RouteParams } from "$app/types";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import PageHeader from "#lib/components/page-header.svelte";
	import Edit from "#modules/quotations/edit.svelte";
	import QuotationsTable from "#modules/quotations/list/quotations-table.svelte";
	import { getQuotationList } from "#modules/quotations/quotations.remote.ts";
	const _props: { params: RouteParams<"/(app)/(modules)/quotations"> } = $props();
	const data = $derived(await getQuotationList());
	refreshOnActivity(() => getQuotationList().refresh(), {
		types: ["quotation", "customer", "material"],
	});
</script>

<div class="print:hidden">
	<PageHeader title={m.quotations_title()} description={m.quotations_intro()}>
		{#snippet actions()}<Edit {data} />{/snippet}
	</PageHeader>
</div>
<QuotationsTable items={data.items} />
