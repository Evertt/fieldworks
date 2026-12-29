<!--
	@component
	What an order asks for, on the phone pages: its description and its units, each a link with
	`href`, or `empty` for an order without units.
-->
<script lang="ts">
	import type { ComponentProps, Snippet } from "svelte";

	import { WorkUnits } from "#lib/orders/components.ts";

	type Units = ComponentProps<typeof WorkUnits>;

	let {
		order,
		href,
		briefing,
		action,
		empty,
	}: {
		order: { description: string; units: Units["units"] };
		href?: Units["href"];
		briefing?: Snippet;
		action?: Units["action"];
		empty?: Snippet;
	} = $props();
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{m.portal_job()}</Card.Title>
	</Card.Header>
	<Card.Content class="flex flex-col gap-4">
		<p class="wrap-anywhere whitespace-pre-line">{order.description}</p>
		{@render briefing?.()}
		{#if order.units.length}
			<WorkUnits units={order.units} {href} {action} />
		{:else}
			{@render empty?.()}
		{/if}
	</Card.Content>
</Card.Root>
