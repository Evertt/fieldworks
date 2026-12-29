<!--
	@component
	An order in the lists of the shells made for a phone (the engineer portal, the planner's): a large
	link to it (`href`), with when, where and what, who does it (`engineer`, for the planner), and how
	many photos it has where the list knows (a unit's orders).
-->
<script lang="ts">
	import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
	import HardHatIcon from "@lucide/svelte/icons/hard-hat";
	import MapPinIcon from "@lucide/svelte/icons/map-pin";

	import EnumBadge from "#lib/components/enum-badge.svelte";
	import type { OrderPriority, OrderStatus } from "#lib/models.ts";
	import { PhotoCount } from "#lib/orders/components.ts";
	import { orderPriorityDisplay, orderStatusDisplay } from "#lib/orders/index.ts";

	let {
		order,
		href,
		when,
		engineer,
		numbered = false,
	}: {
		href: string;
		/** What to show as its time, e.g. the planned time or the completion date. */
		when: string | null;
		engineer?: string | null;
		/** Whether the app's rows, which are shorter, show its number too. */
		numbered?: boolean;
		order: {
			number: string;
			status: OrderStatus;
			priority: OrderPriority;
			description: string;
			customer: { name: string; city: string };
			photos?: readonly unknown[];
		};
	} = $props();
</script>

<a
	{href}
	data-order={order.number}
	data-work-card={numbered ? "numbered" : ""}
	class="flex items-center gap-3 rounded-xl border bg-card p-4 text-card-foreground shadow-xs transition-colors hover:bg-accent active:bg-accent"
>
	<div class="flex min-w-0 flex-1 flex-col gap-2" data-card="grid">
		<div class="flex items-center justify-between gap-2" data-card="row">
			<span class="text-base font-semibold tabular-nums" data-card="when">
				{when ?? m.portal_no_time()}
			</span>
			<span class="text-xs text-muted-foreground tabular-nums" data-card="number"
				>{order.number}</span
			>
		</div>
		<div class="flex flex-col gap-0.5" data-card="row">
			<span class="font-medium wrap-anywhere" data-card="name">{order.customer.name}</span>
			<span class="flex items-center gap-1 text-sm text-muted-foreground" data-card="place">
				<MapPinIcon class="size-3.5 shrink-0" />
				<span class="truncate">{order.customer.city}</span>
			</span>
			{#if engineer}
				<span class="flex items-center gap-1 text-sm text-muted-foreground" data-card="engineer">
					<HardHatIcon class="size-3.5 shrink-0" />
					<span class="truncate">{engineer}</span>
				</span>
			{/if}
		</div>
		<p class="line-clamp-2 text-sm" data-card="job">{order.description}</p>
		<div class="flex flex-wrap gap-2" data-card="state">
			<EnumBadge display={orderStatusDisplay} value={order.status} />
			<!-- The app's shorter rows say only what's out of the ordinary. -->
			{#if !__MOBILE_BACKEND__ || order.priority !== "normal"}
				<EnumBadge display={orderPriorityDisplay} value={order.priority} />
			{/if}
			<PhotoCount count={order.photos?.length ?? 0} />
		</div>
	</div>
	<ChevronRightIcon class="size-5 shrink-0 text-muted-foreground" />
</a>
