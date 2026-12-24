<!--
	@component
	A month on a phone, a day a cell: how much there is on each, and the day chosen. Each day and the
	months before and after are links (`href`), so the choice is in the URL.
-->
<script lang="ts">
	import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
	import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";

	import { currentDay, mondayOf } from "#lib/dates.ts";
	import { formatLongDay, formatMonth, formatNumber, formatWeekday } from "#lib/i18n/index.ts";

	let {
		day,
		counts,
		href,
	}: {
		/** The day chosen, whose month is shown. */
		day: Temporal.PlainDate;
		/** How much there is on a day, by its text (`yyyy-mm-dd`); nothing for a day left out. */
		counts: ReadonlyMap<string, number>;
		href: (day: Temporal.PlainDate) => string;
	} = $props();

	const first = $derived(day.with({ day: 1 }));
	const start = $derived(mondayOf(first));
	const weeks = $derived(Math.ceil((first.dayOfWeek - 1 + day.daysInMonth) / 7));
	const days = $derived(Array.from({ length: weeks * 7 }, (_, i) => start.add({ days: i })));
	const today = currentDay();
</script>

<section
	class="flex flex-col gap-2 rounded-xl border bg-card p-3"
	aria-label={formatMonth(day)}
	data-month={first.toString()}
>
	<div class="flex items-center justify-between">
		<Button
			href={href(first.subtract({ months: 1 }))}
			variant="ghost"
			size="icon"
			aria-label={m.common_month_before()}
			data-sveltekit-replacestate
			data-sveltekit-noscroll
		>
			<ChevronLeftIcon />
		</Button>
		<h2 class="font-semibold">{formatMonth(day)}</h2>
		<Button
			href={href(first.add({ months: 1 }))}
			variant="ghost"
			size="icon"
			aria-label={m.common_month_after()}
			data-sveltekit-replacestate
			data-sveltekit-noscroll
		>
			<ChevronRightIcon />
		</Button>
	</div>
	<div class="grid grid-cols-7 gap-1 text-center">
		{#each days.slice(0, 7) as each (each.dayOfWeek)}
			<span class="text-xs text-muted-foreground">{formatWeekday(each)}</span>
		{/each}
		{#each days as each (each.toString())}
			{@const count = counts.get(each.toString()) ?? 0}
			<a
				href={href(each)}
				class={[
					"flex min-h-11 flex-col items-center justify-center rounded-lg text-sm tabular-nums",
					each.equals(day) ? "bg-primary text-primary-foreground" : "hover:bg-muted",
					each.month !== day.month && "opacity-40",
					each.equals(today) && ["font-bold", !each.equals(day) && "text-primary"],
				]}
				aria-current={each.equals(day) ? "date" : undefined}
				aria-label={count
					? m.common_day_count({ day: formatLongDay(each), count: formatNumber(count) })
					: formatLongDay(each)}
				data-sveltekit-replacestate
				data-sveltekit-noscroll
				data-day={each.toString()}
			>
				{formatNumber(each.day)}
				<span class="h-1.5" aria-hidden="true">
					{#if count}
						<span
							class={[
								"block h-1.5 rounded-full",
								count > 1 ? "w-4" : "w-1.5",
								each.equals(day) ? "bg-primary-foreground" : "bg-primary",
							]}
						></span>
					{/if}
				</span>
			</a>
		{/each}
	</div>
</section>
