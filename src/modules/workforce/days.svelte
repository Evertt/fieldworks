<script lang="ts">
	import { resolve } from "$app/paths";

	import { currentDay } from "#lib/dates.ts";
	import { formatMinutes, formatLongDay, formatKilometres } from "#lib/i18n/index.ts";

	import Entry from "./entry.svelte";
	import type { Worker, Sheet } from "./week.ts";
	let {
		worker,
		options,
		own = false,
		manage = false,
	}: { worker: Worker; options: Sheet["options"]; manage?: boolean; own?: boolean } = $props();
	const names = $derived(new Map(options.map((o) => [o.id, o.name])));
</script>

<div class="divide-y text-sm tabular-nums">
	{#each worker.days as day (day.date.toString())}
		<section class="grid gap-2 py-3" data-day={day.date.toString()}>
			<h3 class="flex justify-between gap-2 font-medium">
				<span class={{ "text-primary": day.date.equals(currentDay()) }}
					>{formatLongDay(day.date)}</span
				><strong>{formatMinutes(day.total)}</strong>
			</h3>
			{#each day.orders as order (order.id)}
				<p>
					{#if order.number}<a
							class="font-medium underline underline-offset-4"
							href={own
								? resolve("/(mobile)/(engineer)/my/[number]", { number: order.number })
								: resolve("/(app)/orders/[number]", { number: order.number })}>{order.number}</a
						>{:else}{m.workforce_order()}{/if} · {formatMinutes(order.minutes)}
				</p>
			{/each}
			{#each day.entries as entry (entry.id)}
				<div class="flex flex-wrap items-center gap-1">
					<p class="mr-auto min-w-0 wrap-anywhere">
						{entry.projectId ? names.get(entry.projectId) : m.workforce_other()} · {formatMinutes(
							entry.minutes,
						)}
						{#if entry.start}<span class="text-muted-foreground">{entry.start}–{entry.end}</span
							>{/if}
						{#if entry.description}<span class="block text-muted-foreground"
								>{entry.description}</span
							>{/if}
					</p>
					{#if own || manage}<Entry
							engineerId={manage ? worker.id : undefined}
							{entry}
							day={day.date}
							{options}
						/>{/if}
				</div>
			{/each}
			{#if day.travel || day.distance}<p class="text-muted-foreground">
					{m.orders_time_travel()} · {formatMinutes(day.travel)} · {formatKilometres(day.distance)}
				</p>{/if}
			{#if day.away}<p>{m.engineers_away()}</p>{/if}
			{#if day.absence}<p>{m.workforce_credit()} · {formatMinutes(day.absence)}</p>{/if}
		</section>
	{/each}
</div>
