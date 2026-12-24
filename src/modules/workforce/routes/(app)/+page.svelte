<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import type { RouteParams } from "$app/types";

	import { canManage } from "#lib/auth/can-manage.ts";
	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import PageHeader from "#lib/components/page-header.svelte";
	import { formatMinutes } from "#lib/i18n/index.ts";
	import Absences from "#modules/workforce/absences.svelte";
	import Days from "#modules/workforce/days.svelte";
	import WeekNav from "#modules/workforce/week-nav.svelte";
	import { selectedDay, csv } from "#modules/workforce/week.ts";
	import { getWeek } from "#modules/workforce/workforce.remote.ts";
	const _props: { params: RouteParams<"/(app)/(modules)/workforce"> } = $props();
	const day = $derived(selectedDay(page.url.searchParams.get("day")).toString());
	const sheet = $derived(await getWeek(day));
	refreshOnActivity(() => getWeek(day).refresh(), {
		types: [
			"order",
			"order_time",
			"engineer",
			"workforce_time",
			"workforce_absence",
			"workforce_contract",
			"workforce_option",
		],
	});
</script>

<PageHeader title={m.workforce_title()} description={m.workforce_hint()}>
	{#snippet actions()}
		{#if await canManage()}<Button
				variant="outline"
				href={resolve("/(app)/(modules)/workforce/settings")}>{m.workforce_settings()}</Button
			>{/if}
		<Button
			href={"data:text/csv;charset=utf-8," + encodeURIComponent(csv(sheet))}
			download={"workforce-" + sheet.start.toString() + ".csv"}>{m.workforce_export()}</Button
		>
	{/snippet}
</PageHeader>
<div class="grid items-start gap-5 xl:grid-cols-[minmax(0,1.8fr)_minmax(20rem,1fr)]">
	<Card.Root
		><Card.Header
			><Card.Title>{m.workforce_office()}</Card.Title>
			<WeekNav start={sheet.start} base={resolve("/(app)/(modules)/workforce")} /></Card.Header
		>
		<Card.Content class="divide-y text-sm tabular-nums">
			<div class="grid grid-cols-[2fr_1fr_1fr_1fr] gap-2 pb-2 text-muted-foreground">
				<span>{m.workforce_engineer()}</span><span>{m.workforce_total()}</span><span
					>{m.workforce_contract()}</span
				><span>{m.workforce_diff()}</span>
			</div>
			{#each sheet.team as worker (worker.id)}
				<details>
					<summary class="grid cursor-pointer grid-cols-[2fr_1fr_1fr_1fr] gap-2 py-3 hover:bg-muted"
						><span class="font-medium">› {worker.name}</span><strong
							>{formatMinutes(worker.total)}</strong
						><span>{formatMinutes(worker.weekly)}</span><span
							>{formatMinutes(worker.difference)}</span
						></summary
					>
					<div class="rounded-md bg-muted/40 p-3">
						<p class="font-medium">
							{m.workforce_balance({
								year: String(sheet.year),
								time: formatMinutes(worker.allowance - worker.used),
							})}
						</p>
						<Days {worker} options={sheet.options} />
					</div>
				</details>
			{/each}
		</Card.Content></Card.Root
	>
	<Absences {sheet} />
</div>
