<!--
	@component
	The time registered on an order: each entry with who worked, when, their travel and extra work, and
	what it counts for; under more than one, or with travel, the totals. `actions` adds an entry's
	buttons.
-->
<script lang="ts">
	import type { Snippet } from "svelte";

	import { formatDate, formatMinutes } from "#lib/i18n/index.ts";

	import type { TimeEntry } from "../server/work-record.ts";
	import { labourBasis, payableMinutes, timeLines, timeTotals, travelLine } from "./time.ts";

	let {
		entries,
		actions,
		laborHours,
	}: { entries: readonly TimeEntry[]; actions?: Snippet<[TimeEntry]>; laborHours: number } =
		$props();

	const totals = $derived(timeTotals(entries));
	const labour = $derived(labourBasis(laborHours, entries));
</script>

<div class="flex flex-col text-sm" data-time>
	{#each entries as entry (entry.id)}
		<div class="flex items-start gap-3 border-b py-3 first:pt-0" data-time-entry={entry.id}>
			<div class="flex min-w-0 flex-1 flex-col gap-0.5">
				<p class="font-medium">{formatDate(entry.day)} · {entry.worker}</p>
				{#each timeLines(entry) as line (line)}
					<p class="text-muted-foreground tabular-nums">{line}</p>
				{/each}
			</div>
			<span class="font-medium whitespace-nowrap tabular-nums">
				{formatMinutes(payableMinutes(entry))}
			</span>
			{@render actions?.(entry)}
		</div>
	{/each}
	<dl class="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 pt-3">
		<dt class="font-medium">{labour.typed ? m.orders_time_entered() : m.orders_time_total()}</dt>
		<dd class="text-right font-medium tabular-nums" data-time-total>
			{formatMinutes(labour.minutes)}
		</dd>
		{#if totals.travel || totals.distance}
			<dt class="text-muted-foreground">{m.orders_time_travel()}</dt>
			<dd class="text-right text-muted-foreground tabular-nums">
				{travelLine(totals.travel, totals.distance)}
			</dd>
		{/if}
	</dl>
</div>
