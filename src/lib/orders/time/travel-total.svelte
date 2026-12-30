<!--
	@component
	The time and distance of a time entry's travel together, with the map's credit when a road
	estimate is among them.
-->
<script lang="ts">
	import type { TravelProposal } from "./travel-proposal.svelte.ts";

	let { travel }: { travel: TravelProposal } = $props();
</script>

{#if travel.line}
	<p class="text-sm font-medium tabular-nums" role="status">
		{m.orders_time_trip_total({ travel: travel.line })}
	</p>
{/if}
{#if travel.byRoad}
	<a
		class="text-xs text-muted-foreground underline underline-offset-2"
		href="https://www.openstreetmap.org/copyright"
		target="_blank"
		rel="noreferrer">{m.orders_route_credit()}</a
	>
{/if}
