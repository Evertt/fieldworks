<!--
	@component
	The planner's orders under a heading, with how many there are: each a card to its page here. `when`
	says what a card shows as its time. Nothing without orders.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import type { ComponentProps } from "svelte";

	import { formatNumber } from "#lib/i18n/index.ts";
	import { WorkCard } from "#lib/orders/components.ts";

	type Order = ComponentProps<typeof WorkCard>["order"] & {
		id: number;
		engineer: string | null;
		scheduledFor: Temporal.Instant | null;
		createdAt: Temporal.Instant;
	};
	let {
		title,
		orders,
		total = orders.length,
		more,
		when,
	}: {
		title: string;
		orders: readonly Order[];
		/** How many there are, when the list shows only the first of them. */
		total?: number;
		/** The office's list of all of them, when there are more. */
		more?: string;
		when: (order: Order) => string | null;
	} = $props();
</script>

{#if orders.length}
	<section class="flex flex-col gap-3" aria-label={title}>
		<h2 class="text-sm font-medium text-muted-foreground">
			{title}
			<span class="tabular-nums">· {formatNumber(total)}</span>
		</h2>
		{#each orders as order (order.id)}
			<WorkCard
				numbered
				{order}
				href={resolve("/(mobile)/(planner)/planner/[number]", { number: order.number })}
				when={when(order)}
				engineer={order.engineer}
			/>
		{/each}
		{#if more && total > orders.length}
			<a
				href={more}
				class="flex min-h-11 items-center text-sm text-muted-foreground underline underline-offset-4"
			>
				{m.portal_planner_more({ count: formatNumber(total - orders.length) })}
			</a>
		{/if}
	</section>
{/if}
