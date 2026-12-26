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

	import { titlePhoneBar } from "./phone-bar.svelte.ts";

	let {
		back,
		above,
		title,
		href,
		order,
		tags = [],
		hidden = false,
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
		/** Whether the page shows a part of the record under a heading of its own. */
		hidden?: boolean;
		children?: Snippet;
	} = $props();

	titlePhoneBar(() => (hidden ? undefined : { back, title: above }));
</script>

<div class="flex flex-col gap-3" data-phone-heading>
	<!-- In the mobile app the way back and the number are in the shell's header (`phone-bar.svelte.ts`). -->
	{#if !__MOBILE_BACKEND__}
		<Button href={back.href} variant="ghost" size="sm" class="-ml-2 self-start">
			<ArrowLeftIcon data-icon="inline-start" />
			{back.label}
		</Button>
	{/if}
	<div class="flex flex-col gap-1">
		{#if !__MOBILE_BACKEND__}
			<span class="text-sm text-muted-foreground tabular-nums">{above}</span>
		{/if}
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
