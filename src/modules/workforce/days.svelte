<script lang="ts">
	import { resolve } from "$app/paths";

	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import { currentDay, dayOf } from "#lib/dates.ts";
	import {
		formatMinutes,
		formatLongDay,
		formatKilometres,
		formatTimeSlot,
		formatDateTime,
	} from "#lib/i18n/index.ts";
	import { minutesBetween } from "#lib/orders/index.ts";

	import { gapLabels } from "./activity.ts";
	import Entry from "./entry.svelte";
	import Journey from "./journey.svelte";
	import { timeline, hasWork, type WorkDay } from "./timeline.ts";
	import type { Worker, Sheet } from "./week.ts";
	import { deleteJourney } from "./workforce.remote.ts";

	let {
		worker,
		options,
		own = false,
		manage = false,
	}: { worker: Worker; options: Sheet["options"]; manage?: boolean; own?: boolean } = $props();
	let selected = $state<number>();
	const removing = new ShownRecord(() =>
		worker.days.flatMap((d) => d.standalone).find((row) => row.id === selected),
	);
	const names = $derived(new Map(options.map((o) => [o.id, o.name])));
</script>

{#snippet source(visit: WorkDay["orders"][number])}
	{#if visit.number}
		<a
			class="font-medium underline underline-offset-4"
			href={own
				? resolve("/(mobile)/(engineer)/my/[number]", { number: visit.number })
				: resolve("/(app)/orders/[number]", { number: visit.number })}>{visit.number}</a
		>
	{:else}{m.workforce_order()}{/if}
{/snippet}

<div class="divide-y text-sm tabular-nums">
	{#each worker.days as day (day.date.toString())}
		{const events = $derived(timeline(day))}
		<section class="grid min-w-0 gap-2 py-4" data-day={day.date.toString()}>
			<h3 class="flex justify-between gap-2 font-medium">
				<span class={{ "text-primary": day.date.equals(currentDay()) }}
					>{formatLongDay(day.date)}</span
				>
				<strong>{formatMinutes(day.total)}</strong>
			</h3>
			{#each [...events.timed, ...events.untimed] as { item, key, time }, index (key)}
				{const gap = $derived(events.gaps.get(key))}
				{#if own && gap}
					<div
						class="flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed px-3 py-1"
						data-gap={gap.start}
					>
						<p>
							{formatTimeSlot(gap.start, gap.end)} · {formatMinutes(
								minutesBetween(gap.start, gap.end),
							)}
						</p>
						<Entry {gap} day={day.date} {options} />
					</div>
				{/if}
				{#if index === events.timed.length}
					<h4 class="mt-1 text-xs font-medium text-muted-foreground" data-untimed>
						{m.workforce_untimed()}
					</h4>
				{/if}
				<div
					class={[
						"grid min-w-0 gap-1 border-l-2 pl-3",
						time ? "border-primary/50" : "border-border",
					]}
					data-event={item.kind}
				>
					{#if events.overlaps.has(key)}<p class="text-xs font-medium text-destructive">
							{events.overnight.has(key)
								? m.workforce_overnight_conflict()
								: m.workforce_gap_conflict()}
						</p>{/if}
					{#if time}<p class="text-xs font-medium text-muted-foreground" data-event-time>
							{!dayOf(time.from).equals(day.date) || !dayOf(time.to).equals(day.date)
								? formatDateTime(time.from) + " – " + formatDateTime(time.to)
								: formatTimeSlot(time.start, time.end)}
						</p>{/if}
					{#if item.kind === "visit"}
						<p>{@render source(item.visit)} · {formatMinutes(item.visit.minutes)}</p>
						{#if item.visit.extraMinutes}<p class="text-xs text-muted-foreground">
								{m.orders_time_extra_title()} · {formatMinutes(item.visit.extraMinutes)}
							</p>{/if}
						{#if item.visit.correctionMinutes}<p class="text-xs text-muted-foreground">
								{m.orders_time_corrected()} · {formatMinutes(item.visit.correctionMinutes)}
							</p>{/if}
					{:else if item.kind === "deduction"}
						<p>
							{@render source(item.visit)} · {m.workforce_deducted({
								time: formatMinutes(item.visit.breakMinutes),
							})}
						</p>
					{:else if item.kind === "leg"}
						<div class="text-xs text-muted-foreground">{@render source(item.visit)}</div>
						<Journey leg={item.leg} {own} day={day.date} />
					{:else if item.kind === "retained"}
						<p>
							{item.actual.source === "company"
								? m.workforce_company_travel()
								: m.workforce_actual()} · {formatMinutes(item.actual.travel)} · {formatKilometres(
								item.actual.distance,
							)}
							{#if own}<Button
									variant="ghost"
									class="min-h-11"
									onclick={() => {
										selected = item.actual.id;
										removing.open = true;
									}}>{m.common_delete()}</Button
								>{/if}
						</p>
					{:else if item.kind === "absence"}
						<p>
							<a class="underline underline-offset-4" href="#absences">{m.workforce_credit()}</a> · {formatMinutes(
								item.minutes,
							)}
						</p>
					{:else if item.kind === "entry" || item.kind === "drive"}
						{const entry = $derived(item.entry)}
						{const primary = $derived(item.kind === "entry" || !hasWork(entry))}
						<div
							id={primary ? "time-" + entry.id : undefined}
							class="flex flex-wrap items-center gap-1"
						>
							<p class="mr-auto min-w-0 wrap-anywhere">
								{#if item.kind === "entry"}
									{entry.gap
										? gapLabels[entry.gap]()
										: entry.projectId
											? names.get(entry.projectId)
											: m.workforce_other()} · {formatMinutes(
										entry.gap === "break" && time
											? minutesBetween(time.start, time.end)
											: entry.minutes,
									)}
									{#if entry.correctionMinutes}<span class="block text-xs text-muted-foreground"
											>{m.orders_time_corrected()} · {formatMinutes(entry.correctionMinutes)}</span
										>{/if}
								{:else}
									{m.workforce_actual()} · {formatMinutes(entry.travel)} · {formatKilometres(
										entry.distance,
									)}
								{/if}
								{#if entry.description && primary}<span class="block text-muted-foreground"
										>{entry.description}</span
									>{/if}
							</p>
							{#if (own || manage) && !primary}<a
									class="underline underline-offset-4"
									href={"#time-" + entry.id}>{m.workforce_edit()}</a
								>{:else if own || manage}<Entry
									engineerId={manage ? worker.id : undefined}
									{entry}
									day={day.date}
									{options}
								/>{/if}
						</div>
					{/if}
				</div>
			{/each}
			{#if day.away}<p>{m.engineers_away()}</p>{/if}
			{#if day.travel || day.distance}<p class="text-xs font-medium text-muted-foreground">
					{m.orders_time_travel()} · {formatMinutes(day.travel)} · {formatKilometres(day.distance)}
				</p>{/if}
		</section>
	{/each}
</div>

{#if own && removing.record}
	<ConfirmDialog
		bind:open={removing.open}
		form={deleteJourney.for(removing.key)}
		hidden={{ id: String(removing.record.id), version: removing.version }}
		title={m.workforce_remove()}
		description={formatMinutes(removing.record.travel) +
			" · " +
			formatKilometres(removing.record.distance)}
		confirmLabel={m.common_delete()}
		done={m.workforce_saved()}
		destructive
	/>
{/if}
