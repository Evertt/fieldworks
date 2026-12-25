<!--
	@component
	An order on the dispatch board: time, number, customer and type, with its priority as the colour
	of the left edge. Open orders can be dragged (`ondragstart`) and have a button to plan them in a
	dialog (`onschedule`).
-->
<script lang="ts">
	import CalendarClockIcon from "@lucide/svelte/icons/calendar-clock";

	import { formatDate, formatTime, formatNumber } from "#lib/i18n/index.ts";
	import { isOpenOrder, type OrderPriority } from "#lib/models.ts";
	import { OrderLink } from "#lib/orders/components.ts";
	import {
		dayOfJob,
		orderPriorityDisplay,
		orderStatusDisplay,
		orderTypeDisplay,
		unitsSummary,
	} from "#lib/orders/index.ts";
	import { cn } from "#lib/utils.ts";

	import type { getSchedule } from "../schedule.remote.ts";

	type Order = Awaited<ReturnType<typeof getSchedule>>["orders"][number];

	let {
		order,
		day,
		engineer,
		pending = false,
		ondragstart,
		ondragend,
		onschedule,
		position,
	}: {
		order: Order;
		/** The day it's shown on, to say which of a job of several days it is. */
		day?: Temporal.PlainDate;
		position?: number;
		/** The engineer's name, where the card isn't in the engineer's row. */
		engineer?: string;
		/** Whether a move of this order is on its way to the server. */
		pending?: boolean;
		ondragstart?: (event: DragEvent) => void;
		ondragend?: (event: DragEvent) => void;
		onschedule?: () => void;
	} = $props();

	const ofJob = $derived(day ? dayOfJob(order, day) : "");
	const open = $derived(isOpenOrder(order.status));
	const priority = $derived(orderPriorityDisplay[order.priority]);
	const status = $derived(orderStatusDisplay[order.status]);
	const type = $derived(orderTypeDisplay[order.type]);
	// Its first unit and how many more, e.g. "Deur 07 +14".
	const units = $derived(unitsSummary(order.unit, order.unitCount));
	// E.g. `ORD-`, shown only to screen readers.
	const prefix = $derived(/^[A-Z]+-/.exec(order.number)?.[0] ?? "");

	const edge: Record<OrderPriority, string> = {
		low: "border-l-border",
		normal: "border-l-muted-foreground/40",
		high: "border-l-primary",
		urgent: "border-l-destructive",
	};
</script>

<div
	class={cn(
		"group/card @container relative flex min-w-0 flex-col gap-0.5 rounded-md border border-l-4 p-1.5 text-xs",
		edge[order.priority],
		// What's done lies back, but stays readable.
		open ? "bg-card shadow-xs" : "bg-muted",
		open && ondragstart && "cursor-grab active:cursor-grabbing",
		pending && "animate-pulse",
	)}
	draggable={open && !!ondragstart}
	{ondragstart}
	{ondragend}
	data-order={order.number}
	role="group"
	aria-label={order.number}
>
	<div class="flex items-center gap-1">
		{#if position}<Badge>{formatNumber(position)}</Badge>{/if}<span
			class="truncate text-muted-foreground tabular-nums"
		>
			{order.scheduledFor
				? formatTime(order.scheduledFor)
				: m.schedule_since({ date: formatDate(order.createdAt) })}
		</span>
		<span class="shrink-0" title={m.schedule_priority({ priority: priority.label })}>
			<priority.icon
				class={cn("size-3", order.priority === "urgent" && "text-destructive")}
				aria-hidden="true"
			/>
			<span class="sr-only">{m.schedule_priority({ priority: priority.label })}</span>
		</span>
		{#if !open}
			<!-- Its icon, and in words where the card has room for them. -->
			<span class="flex shrink-0 items-center gap-1 text-muted-foreground" title={status.label}>
				<status.icon class="size-3" aria-hidden="true" />
				<span class="sr-only @[11rem]:not-sr-only">{status.label}</span>
			</span>
		{/if}
		{#if open && onschedule}
			<Button
				variant="ghost"
				size="icon-xs"
				class={cn(
					"-my-1 ms-auto shrink-0",
					// In a narrow column it shows over the card when it's pointed at or focused.
					"pointer-fine:@max-[11rem]:absolute pointer-fine:@max-[11rem]:end-0.5 pointer-fine:@max-[11rem]:top-1.5 pointer-fine:@max-[11rem]:bg-card pointer-fine:@max-[11rem]:opacity-0",
					"group-hover/card:opacity-100! focus-visible:opacity-100!",
				)}
				aria-label={m.schedule_order({ number: order.number })}
				title={m.schedule_order_ellipsis()}
				onclick={onschedule}
			>
				<CalendarClockIcon />
			</Button>
		{/if}
	</div>
	<!--
		Not preloaded on hover: dragging a card over the others would preload their pages, each in a
		fork (`forkPreloads`), and a card the move re-created meanwhile never ran its effects, so it
		kept pulsing (docs/upstream-bugs/README.md, 8). No hover card either: the board's card shows
		the order already, and a hover card would cover the cells a card is dragged to.
	-->
	<OrderLink
		number={order.number}
		class="truncate font-medium underline-offset-4 hover:underline"
		draggable="false"
		data-sveltekit-preload-data={false}
		title={order.number}
		preview={false}
	>
		<!-- The prefix is the same on every card; the rest fits a narrow column. -->
		<span class="sr-only">{prefix}</span>{order.number.slice(prefix.length)}
	</OrderLink>
	{#if ofJob}<span class="truncate font-medium" data-day-of-job>{ofJob}</span>{/if}
	<span class="truncate" title={order.customer.name}>{order.customer.name}</span>
	{#if units}
		<span class="truncate text-muted-foreground" title={units} data-units>{units}</span>
	{/if}
	<span class="flex items-center gap-1 truncate text-muted-foreground">
		<type.icon class="size-3 shrink-0" />
		<span class="truncate"
			>{type.label}{#if engineer}&ensp;·&ensp;{engineer}{/if}</span
		>
	</span>
</div>
