<!--
	@component
	The time registered on an order: each entry with who worked, when, their travel and extra work, and
	what it counts for; under more than one, or with travel, the totals. `actions` adds an entry's
	buttons.
-->
<script lang="ts">
	import type { Snippet } from "svelte";

	import { formatDate, formatKilometres, formatMinutes } from "#lib/i18n/index.ts";

	import type { TimeEntry } from "../server/work-record.ts";
	import { payableMinutes, timeTotals } from "./time.ts";

	let { entries, actions }: { entries: readonly TimeEntry[]; actions?: Snippet<[TimeEntry]> } =
		$props();

	const totals = $derived(timeTotals(entries));

	/** Travel in one line, e.g. "Travel: 35 min · 24 km"; empty without any. */
	const travelLine = (minutes: number, distance: number) =>
		[
			...(minutes ? [formatMinutes(minutes)] : []),
			...(distance ? [formatKilometres(distance)] : []),
		].join(" · ");
</script>

<div class="flex flex-col text-sm" data-time>
	{#each entries as entry (entry.id)}
		{@const travel = travelLine(
			entry.travelToMinutes + entry.travelBackMinutes,
			entry.distanceTo + entry.distanceBack,
		)}
		<div class="flex items-start gap-3 border-b py-3 first:pt-0" data-time-entry={entry.id}>
			<div class="flex min-w-0 flex-1 flex-col gap-0.5">
				<p class="font-medium">{formatDate(entry.day)} · {entry.worker}</p>
				{#if entry.workStart && entry.workEnd}
					<p class="text-muted-foreground tabular-nums">
						{m.orders_time_times({ start: entry.workStart, end: entry.workEnd })}
						{#if entry.breakMinutes}
							· {m.orders_time_with_break({ minutes: formatMinutes(entry.breakMinutes) })}
						{/if}
					</p>
				{/if}
				{#if travel}
					<p class="text-muted-foreground tabular-nums">{m.orders_time_travel()}: {travel}</p>
				{/if}
				{#if entry.extraMinutes}
					<p class="text-muted-foreground">
						{m.orders_time_extra_title()}: {formatMinutes(entry.extraMinutes)}
						{#if entry.extraUnforeseen}({m.orders_time_unforeseen()}){/if}
						{#if entry.extraDescription}· {entry.extraDescription}{/if}
					</p>
				{/if}
				{#if entry.correctionMinutes}
					<p class="text-muted-foreground tabular-nums">
						{m.orders_time_corrected()}: {formatMinutes(entry.correctionMinutes)}
					</p>
				{/if}
			</div>
			<span class="font-medium whitespace-nowrap tabular-nums">
				{formatMinutes(payableMinutes(entry))}
			</span>
			{@render actions?.(entry)}
		</div>
	{/each}
	<dl class="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 pt-3">
		<dt class="font-medium">{m.orders_time_total()}</dt>
		<dd class="text-right font-medium tabular-nums" data-time-total>
			{formatMinutes(totals.payable)}
		</dd>
		{#if totals.travel || totals.distance}
			<dt class="text-muted-foreground">{m.orders_time_travel()}</dt>
			<dd class="text-right text-muted-foreground tabular-nums">
				{travelLine(totals.travel, totals.distance)}
			</dd>
		{/if}
	</dl>
</div>
