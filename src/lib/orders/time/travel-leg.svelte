<!--
	@component
	The minutes and kilometres of one leg of a time entry's travel (`TravelProposal`), there or
	`back`, and the offer to leave out a distance that's `missing`. The time dialog and the review
	before completion both show it.
-->
<script lang="ts">
	import type { RemoteFormField } from "$app/server";
	import type { Snippet } from "svelte";

	import NumberField from "#lib/components/form/number-field.svelte";

	import type { TravelProposal } from "./travel-proposal.svelte.ts";

	type LegField = "travelToMinutes" | "distanceTo" | "travelBackMinutes" | "distanceBack";

	let {
		fields,
		leg,
		back = false,
		missing,
		collapsed = false,
		onedit,
		children,
	}: {
		fields: Record<LegField, RemoteFormField<number>>;
		leg: TravelProposal["outbound"];
		back?: boolean;
		missing: boolean;
		/** Hides the fields, which are still sent. */
		collapsed?: boolean;
		/** Called before a typed value is kept. */
		onedit?: () => void;
		/** Between the fields and the offer. */
		children?: Snippet;
	} = $props();
</script>

<!-- No size container: Chromium can collapse one inside a fieldset.
     Leave room below the focused input for the return switch above the iOS toolbar. -->
<div class={collapsed ? "hidden" : ["grid grid-cols-2 gap-4", !back && "[&_input]:scroll-mb-48"]}>
	<NumberField
		field={back ? fields.travelBackMinutes : fields.travelToMinutes}
		label={back ? m.orders_time_travel_back() : m.orders_time_travel_to()}
		value={leg.minutes}
		description={leg.minutesHint}
		onvalue={(value) => {
			onedit?.();
			leg.setMinutes(value);
		}}
		min={0}
	/>
	<NumberField
		field={back ? fields.distanceBack : fields.distanceTo}
		label={back ? m.orders_time_distance_back() : m.orders_time_distance_to()}
		value={leg.distance}
		description={leg.distanceHint}
		onvalue={(value) => {
			onedit?.();
			leg.setDistance(value);
		}}
		min={0}
	/>
</div>
{@render children?.()}
{#if missing}
	<Button type="button" class="min-h-11" variant="outline" onclick={() => leg.setDistance(0)}>
		{m.orders_quick_without()}
	</Button>
{/if}
