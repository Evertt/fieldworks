<script lang="ts">
	import { resolve } from "$app/paths";
	import type { RouteParams } from "$app/types";

	import AppBar from "#lib/client/app-bar.svelte";
	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import Decision from "#modules/quotations/decision.svelte";
	import { getMyQuotations } from "#modules/quotations/quotations.remote.ts";
	import Sheet from "#modules/quotations/sheet.svelte";
	const _props: { params: RouteParams<"/(customer)/(modules)/quotations/portal"> } = $props();
	const offers = $derived(await getMyQuotations());
	refreshOnActivity(() => getMyQuotations().refresh(), { types: ["quotation"] });
</script>

<div class="print:hidden">
	<AppBar
		title={m.quotations_title()}
		back={{ href: resolve("/(customer)/portal/more"), label: m.client_tab_more() }}
	/>
	<p class="text-sm text-muted-foreground">{m.quotations_client()}</p>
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
