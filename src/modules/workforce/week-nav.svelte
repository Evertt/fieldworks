<script lang="ts">
	import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
	import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";

	import { currentDay, mondayOf } from "#lib/dates.ts";
	import { formatDate } from "#lib/i18n/index.ts";
	let {
		start,
		base,
		monthly = false,
	}: { start: Temporal.PlainDate; base: string; monthly?: boolean } = $props();
	const href = (weeks: number) =>
		base +
		(monthly ? "?period=month&day=" : "?day=") +
		start.add(monthly ? { months: weeks } : { weeks }).toString();
</script>

<nav class="flex flex-wrap items-center justify-between gap-2">
	<Button
		size="icon"
		variant="outline"
		aria-label={monthly ? m.workforce_prev_month() : m.workforce_previous()}
		href={href(-1)}><ChevronLeftIcon /></Button
	>
	<div class="text-center text-sm font-semibold">
		{formatDate.range(
			start,
			monthly ? start.with({ day: start.daysInMonth }) : start.add({ days: 6 }),
		)}
	</div>
	<Button
		size="icon"
		variant="outline"
		aria-label={monthly ? m.workforce_next_month() : m.workforce_next()}
		href={href(1)}><ChevronRightIcon /></Button
	>
	{#if !start.equals(monthly ? currentDay().with({ day: 1 }) : mondayOf(currentDay()))}<Button
			variant="ghost"
			href={monthly ? base + "?period=month" : base}
			>{monthly ? m.workforce_this_month() : m.workforce_today()}</Button
		>{/if}
</nav>
