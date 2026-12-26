<!--
	@component
	The top of a record's page in the shells made for a phone (the engineer portal, the planner's):
	the way back, its number or code above its title, a line or two about it (`children`), and for an
	order its status, tags, priority and type.
-->
<script lang="ts">
	import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
	import type { ComponentProps, Snippet } from "svelte";

	import EnumBadge from "#lib/components/enum-badge.svelte";
	import type { OrderPriority, OrderStatus, OrderType } from "#lib/models.ts";
	import { OrderTags, TypeLabel } from "#lib/orders/components.ts";
	import { orderPriorityDisplay, orderStatusDisplay } from "#lib/orders/index.ts";

	let {
		back,
		above,
		title,
		href,
		order,
		tags = [],
		children,
	}: {
		back: { href: string; label: string };
		/** The record's number or code. */
		above: string;
		title: string;
		/** The page of what the title names, if it's another record's (an order's customer). */
		href?: string;
		order?: { status: OrderStatus; priority: OrderPriority; type: OrderType };
		/** The order's tags, for the office. */
		tags?: ComponentProps<typeof OrderTags>["tags"];
		children?: Snippet;
	} = $props();
</script>

<div class="flex flex-col gap-3">
	<Button href={back.href} variant="ghost" size="sm" class="-ml-2 self-start" data-back>
		<ArrowLeftIcon data-icon="inline-start" />
		{back.label}
	</Button>
	<div class="flex flex-col gap-1">
		<span class="text-sm text-muted-foreground tabular-nums">{above}</span>
		<h1 class="text-2xl font-semibold tracking-tight">
			{#if href}
				<a class="underline-offset-4 hover:underline" {href}>{title}</a>
			{:else}
				{title}
			{/if}
		</h1>
		{@render children?.()}
	</div>
	{#if order}
		<div class="flex flex-wrap items-center gap-2">
			<EnumBadge display={orderStatusDisplay} value={order.status} />
			<OrderTags {tags} />
			<EnumBadge display={orderPriorityDisplay} value={order.priority} />
			<TypeLabel type={order.type} />
		</div>
	{/if}
</div>
