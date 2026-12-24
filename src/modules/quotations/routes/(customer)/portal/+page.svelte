<script lang="ts">
	import { resolve } from "$app/paths";
	import type { RouteParams } from "$app/types";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import PageHeader from "#lib/components/page-header.svelte";
	import Decision from "#modules/quotations/decision.svelte";
	import { getMyQuotations } from "#modules/quotations/quotations.remote.ts";
	import Sheet from "#modules/quotations/sheet.svelte";
	const _props: { params: RouteParams<"/(customer)/(modules)/quotations/portal"> } = $props();
	const offers = $derived(await getMyQuotations());
	refreshOnActivity(() => getMyQuotations().refresh(), { types: ["quotation"] });
</script>

<div class="print:hidden">
	<PageHeader
		title={m.quotations_title()}
		description={m.quotations_client()}
		breadcrumbs={[
			{ label: m.client_tab_more(), href: resolve("/(customer)/portal/more") },
			{ label: m.quotations_title() },
		]}
	/>
</div>
{#each offers as offer (offer.id)}
	<Sheet {offer}>
		{#if offer.state === "sent" && !offer.expired}
			<Decision {offer} accept />
			<Decision {offer} accept={false} />
		{/if}
	</Sheet>
{:else}
	<p>{m.quotations_empty()}</p>
{/each}
