<!-- Any of the tenant's orders, by its number, customer, reference or description; the newest first. -->
<script lang="ts">
	import { Debounced } from "runed";

	import { formatDate } from "#lib/i18n/index.ts";

	import OrderCards from "../order-cards.svelte";
	import { searchOrders } from "../planner.remote.ts";

	let term = $state("");
	const settled = new Debounced(() => term.trim(), 250);
	const found = $derived(await searchOrders(settled.current));
</script>

<svelte:head>
	<title>{m.portal_planner_search()}</title>
</svelte:head>

<h1 class="text-2xl font-semibold tracking-tight">{m.portal_planner_search()}</h1>
<Input
	type="search"
	bind:value={term}
	maxlength={100}
	placeholder={m.portal_planner_search_hint()}
	aria-label={m.portal_planner_search_hint()}
/>
<OrderCards
	title={settled.current ? m.portal_planner_found() : m.portal_planner_newest()}
	orders={found}
	when={(order) => (order.scheduledFor ? formatDate(order.scheduledFor) : m.portal_not_planned())}
/>
{#if !found.length}<p class="text-muted-foreground">{m.portal_planner_nothing()}</p>{/if}
