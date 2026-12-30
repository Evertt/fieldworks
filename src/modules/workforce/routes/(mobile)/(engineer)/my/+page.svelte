<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import type { RouteParams } from "$app/types";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import { currentDay, mondayOf } from "#lib/dates.ts";
	import { formatMinutes } from "#lib/i18n/index.ts";
	import AppBar from "#lib/shells/app-bar.svelte";
	import Absences from "#modules/workforce/absences.svelte";
	import Days from "#modules/workforce/days.svelte";
	import Entry from "#modules/workforce/entry.svelte";
	import WeekNav from "#modules/workforce/week-nav.svelte";
	import { selectedDay } from "#modules/workforce/week.ts";
	import { myWeek } from "#modules/workforce/workforce.remote.ts";
	const _props: { params: RouteParams<"/(mobile)/(engineer)/(modules)/workforce/my"> } = $props();
	const day = $derived(selectedDay(page.url.searchParams.get("day")));
	const sheet = $derived(await myWeek(day.toString()));
	const worker = $derived(sheet.team[0]);
	refreshOnActivity(() => myWeek(day.toString()).refresh(), {
		types: [
			"order",
			"order_time",
			"workforce_time",
			"workforce_journey",
			"workforce_absence",
			"workforce_contract",
			"workforce_option",
		],
	});
</script>

<svelte:head><title>{m.workforce_title()}</title></svelte:head>
<AppBar title={m.workforce_title()} />
<WeekNav start={sheet.start} base={resolve("/(mobile)/(engineer)/(modules)/workforce/my")} />
<Card.Root>
	<Card.Header>
		<Card.Title class="text-2xl tabular-nums">{formatMinutes(worker.total)}</Card.Title>
		<Card.Description
			>{m.workforce_contract()} · {formatMinutes(worker.weekly)}<br />{m.workforce_diff()} · {formatMinutes(
				worker.difference,
			)}</Card.Description
		>
	</Card.Header>
	<Card.Content class="grid gap-3">
		<Entry
			day={sheet.start.equals(mondayOf(currentDay())) ? currentDay() : sheet.start}
			options={sheet.options}
		/>
		<p class="text-xs text-muted-foreground">{m.workforce_hint()}</p>
	</Card.Content>
</Card.Root>
<Absences {sheet} own />
<Card.Root><Card.Content><Days {worker} options={sheet.options} own /></Card.Content></Card.Root>
