<!--
	@component
	The board on narrow screens: a list per day, whose heading sticks to the top while its day's
	orders scroll by. The orders can't be dragged here, only planned with `onschedule`.
-->
<script lang="ts">
	import { formatLongDay } from "#lib/i18n/index.ts";

	import type { ScheduleOrder } from "./board.ts";
	import { absentOn, type Schedule } from "./board.ts";
	import { cellKey, namesOn, visits } from "./board.ts";
	import OrderCard from "./order-card.svelte";
	import Sequence from "./sequence.svelte";
	let {
		absences,
		days,
		today,
		ordersOn,
		names,
		cells,
		onschedule,
	}: {
		absences: Schedule["absences"];
		days: Temporal.PlainDate[];
		/** The day to mark (`yyyy-mm-dd`). */
		today: Temporal.PlainDate;
		/** The orders scheduled on a day. */
		ordersOn: (day: Temporal.PlainDate) => ScheduleOrder[];
		/** The engineers' names by id, shown on the cards. */
		names: Map<number, string>;
		cells: Map<string, ScheduleOrder[]>;
		onschedule: (order: ScheduleOrder) => void;
	} = $props();
</script>

<div class="flex flex-col gap-4 lg:hidden">
	{#each days as day (day.toString())}
		{const orders = $derived(ordersOn(day))}
		{const isToday = $derived(day.equals(today))}
		<section aria-label={formatLongDay(day)} class="flex flex-col gap-2">
			<!-- Sticks to the top while its day's orders scroll by, opaque above them. -->
			<h2
				class="sticky top-(--app-bar-height) z-10 -my-1.5 flex items-center gap-2 bg-background py-1.5 text-sm font-medium"
				aria-current={isToday ? "date" : undefined}
			>
				{formatLongDay(day)}
				{#if isToday}<Badge>{m.schedule_today()}</Badge>{/if}
				<span class="ms-auto text-xs text-muted-foreground tabular-nums">
					{m.common_count_orders({ count: orders.length })}
				</span>
			</h2>
			{#each absentOn(absences, day) as item}<p class="text-sm text-destructive">
					{names.get(item.engineerId)} · {item.label ?? m.engineers_away()}
				</p>{/each}
			{#each names as [id, name] (id)}
				{const stops = $derived(visits(cells.get(cellKey(id, day)) ?? []))}
				{#if stops.length > 1}<div class="flex items-center justify-between gap-2">
						<span class="text-sm">{name}</span>
						<div><Sequence orders={stops} engineerId={id} {name} {day} /></div>
					</div>{/if}
			{/each}
			{#each orders as order (order.id)}
				<OrderCard
					{order}
					{day}
					engineer={namesOn(order, day, names).join(", ")}
					onschedule={() => onschedule(order)}
				/>
			{:else}
				<p class="text-sm text-muted-foreground">{m.schedule_nothing_scheduled()}</p>
			{/each}
		</section>
	{/each}
</div>
