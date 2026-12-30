<!-- What's planned on a day (`?on=`, today without it), by engineer, those of nobody first. -->
<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import CalendarOffIcon from "@lucide/svelte/icons/calendar-off";
	import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
	import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
	import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import MonthCalendar from "#lib/components/month-calendar.svelte";
	import { currentDay, isDay } from "#lib/dates.ts";
	import { formatLongDay, formatTime } from "#lib/i18n/index.ts";
	import { dayOfJob } from "#lib/orders/index.ts";
	import AppBar from "#lib/shells/app-bar.svelte";

	import OrderCards from "../order-cards.svelte";
	import { getPlannerDay, getPlannerMonth } from "../planner.remote.ts";

	const asked = $derived(page.url.searchParams.get("on") ?? undefined);
	const day = $derived(isDay(asked) ? Temporal.PlainDate.from(asked) : currentDay());
	const orders = $derived(await getPlannerDay(day.toString()));
	const teams = $derived(
		[...Map.groupBy(orders, (order) => order.engineerId)].toSorted(([, a], [, b]) =>
			(a[0].engineer ?? "").localeCompare(b[0].engineer ?? ""),
		),
	);

	const href = (on: Temporal.PlainDate) =>
		`${resolve("/(mobile)/(planner)/planner/day")}?on=${on.toString()}`;
	const to = (days: number) => href(day.add({ days }));
	let showMonth = $state(false);
	const month = $derived(day.with({ day: 1 }).toString());

	refreshOnActivity(
		async () => {
			await Promise.all([
				getPlannerDay(day.toString()).refresh(),
				showMonth && getPlannerMonth(month).refresh(),
			]);
		},
		{ types: ["order", "customer"] },
	);
</script>

<svelte:head>
	<title>{m.portal_planner_day()}</title>
</svelte:head>

<AppBar title={m.portal_planner_day()} />

<div class="flex items-center justify-between gap-2">
	<Button
		href={to(-1)}
		variant="outline"
		size="icon-lg"
		aria-label={m.portal_planner_day_before()}
		data-sveltekit-replacestate
	>
		<ChevronLeftIcon />
	</Button>

	<button
		type="button"
		class="inline-flex min-h-11 items-center gap-1.5 text-center text-xl font-semibold tracking-tight"
		aria-expanded={showMonth}
		title={m.portal_planner_month()}
		onclick={() => (showMonth = !showMonth)}
	>
		{day.equals(currentDay()) ? m.portal_today() : formatLongDay(day)}
		<ChevronDownIcon class={["size-5 transition-transform", showMonth && "rotate-180"]} />
	</button>

	<Button
		href={to(1)}
		variant="outline"
		size="icon-lg"
		aria-label={m.portal_planner_day_after()}
		data-sveltekit-replacestate
	>
		<ChevronRightIcon />
	</Button>
</div>

{#if showMonth}
	<MonthCalendar
		{day}
		counts={new Map((await getPlannerMonth(month)).map(({ on, count }) => [on, count]))}
		{href}
	/>
{/if}

{#each teams as [engineer, theirs] (engineer)}
	<OrderCards
		title={theirs[0].engineer ?? m.portal_planner_nobody()}
		orders={theirs}
		when={(order) =>
			order.scheduledFor &&
			[formatTime(order.scheduledFor), dayOfJob(order, day)].filter(Boolean).join(" · ")}
	/>
{:else}
	<Empty.Root class="border">
		<Empty.Header>
			<Empty.Media variant="icon"><CalendarOffIcon /></Empty.Media>
			<Empty.Title>{m.portal_nothing_planned()}</Empty.Title>
		</Empty.Header>
	</Empty.Root>
{/each}
