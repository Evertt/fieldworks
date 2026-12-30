<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import type { RouteParams } from "$app/types";

	import { canManage } from "#lib/auth/can-manage.ts";
	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import PageHeader from "#lib/components/page-header.svelte";
	import { formatMinutes } from "#lib/i18n/index.ts";
	import { saveWorkbook, toWorkbook } from "#lib/spreadsheet.ts";
	import AbsenceEditor from "#modules/workforce/absence-editor.svelte";
	import Absences from "#modules/workforce/absences.svelte";
	import Days from "#modules/workforce/days.svelte";
	import Entry from "#modules/workforce/entry.svelte";
	import WeekNav from "#modules/workforce/week-nav.svelte";
	import { hoursSheet, selectedDay } from "#modules/workforce/week.ts";
	import { getMonth, getWeek } from "#modules/workforce/workforce.remote.ts";
	const _props: { params: RouteParams<"/(app)/(modules)/workforce"> } = $props();
	const day = $derived(selectedDay(page.url.searchParams.get("day")).toString());
	const monthly = $derived(page.url.searchParams.get("period") === "month");
	const base = resolve("/(app)/(modules)/workforce");
	const query = $derived(monthly ? getMonth(day) : getWeek(day));
	const [sheet, manage] = $derived(await Promise.all([query, canManage()]));
	refreshOnActivity(() => query.refresh(), {
		types: [
			"order",
			"order_time",
			"engineer",
			"workforce_time",
			"workforce_journey",
			"workforce_absence",
			"workforce_contract",
			"workforce_option",
		],
	});
</script>

<PageHeader
	title={m.workforce_title()}
	description={sheet.details ? m.workforce_hint() : m.workforce_hint_planner()}
>
	{#snippet actions()}
		{#if manage}<Button variant="outline" href={resolve("/(app)/(modules)/workforce/settings")}
				>{m.workforce_settings()}</Button
			>{/if}
		<!-- (The mobile app can't save a file the page makes.) -->
		{#if !__MOBILE_BACKEND__}
			<Button
				onclick={async () =>
					saveWorkbook(await toWorkbook(hoursSheet(sheet)), `workforce-${sheet.start}`)}
				>{m.workforce_export()}</Button
			>
		{/if}
	{/snippet}
</PageHeader>
<div
	class={[
		"grid items-start gap-5",
		sheet.details && "xl:grid-cols-[minmax(0,1.8fr)_minmax(20rem,1fr)]",
	]}
>
	<Card.Root
		><Card.Header
			><Card.Title>{monthly ? m.workforce_month() : m.workforce_office()}</Card.Title>
			<Card.Action
				><Button variant="outline" href={base + "?day=" + day + (monthly ? "" : "&period=month")}
					>{monthly ? m.workforce_week() : m.workforce_month()}</Button
				></Card.Action
			>
			<div class="col-span-full pt-2">
				<WeekNav {monthly} start={sheet.start} {base} />
			</div></Card.Header
		>
		<Card.Content class="divide-y text-sm tabular-nums">
			<div class="grid grid-cols-[2fr_1fr_1fr_1fr] gap-2 pb-2 text-muted-foreground">
				<span>{m.workforce_engineer()}</span><span>{m.workforce_total()}</span><span
					>{m.workforce_contract()}</span
				><span>{m.workforce_diff()}</span>
			</div>
			{#each sheet.team as worker (worker.id)}
				<details data-worker={worker.id}>
					<summary class="grid cursor-pointer grid-cols-[2fr_1fr_1fr_1fr] gap-2 py-3 hover:bg-muted"
						><span class="font-medium">› {worker.name}</span><strong
							>{formatMinutes(worker.total)}</strong
						><span>{formatMinutes(worker.target)}</span><span
							>{formatMinutes(worker.difference)}</span
						></summary
					>
					<div class="rounded-md bg-muted/40 p-3">
						{#if sheet.details}<p class="font-medium">
								{m.workforce_balance({
									year: String(sheet.year),
									time: formatMinutes(worker.allowance - worker.used),
								})}
							</p>{/if}
						{#if manage}<div class="my-2 flex flex-wrap items-center gap-2">
								<Entry
									engineerId={worker.id}
									day={selectedDay(day)}
									options={sheet.options}
								/><AbsenceEditor {sheet} engineerId={worker.id} /><AbsenceEditor
									{sheet}
									engineerId={worker.id}
									sick
								/>
							</div>{/if}
						<Days {manage} {worker} options={sheet.options} />
					</div>
				</details>
			{/each}
		</Card.Content></Card.Root
	>
	{#if sheet.details}<Absences {manage} {sheet} />{/if}
</div>
