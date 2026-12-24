<!-- What's planned on a day (`?on=`, today without it), by engineer, those of nobody first. -->
<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import CalendarOffIcon from "@lucide/svelte/icons/calendar-off";
	import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
	import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import { currentDay, isDay } from "#lib/dates.ts";
	import { formatLongDay, formatTime } from "#lib/i18n/index.ts";

	import OrderCards from "../order-cards.svelte";
	import { getPlannerDay } from "../planner.remote.ts";

	const asked = $derived(page.url.searchParams.get("on") ?? undefined);
	const day = $derived(isDay(asked) ? Temporal.PlainDate.from(asked) : currentDay());
	const orders = $derived(await getPlannerDay(day.toString()));
	const teams = $derived(
		[...Map.groupBy(orders, (order) => order.engineerId)].toSorted(([, a], [, b]) =>
			(a[0].engineer ?? "").localeCompare(b[0].engineer ?? ""),
		),
	);

	const to = (days: number) =>
		`${resolve("/(planner)/planner/day")}?on=${day.add({ days }).toString()}`;

	refreshOnActivity(() => getPlannerDay(day.toString()).refresh(), {
		types: ["order", "customer"],
	});
</script>

<svelte:head>
	<title>{m.portal_planner_day()}</title>
</svelte:head>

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
	<h1 class="text-center text-xl font-semibold tracking-tight">
		{day.equals(currentDay()) ? m.portal_today() : formatLongDay(day)}
	</h1>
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

{#each teams as [engineer, theirs] (engineer)}
	<OrderCards
		title={theirs[0].engineer ?? m.portal_planner_nobody()}
		orders={theirs}
		when={(order) => order.scheduledFor && formatTime(order.scheduledFor)}
	/>
{:else}
	<Empty.Root class="border">
		<Empty.Header>
			<Empty.Media variant="icon"><CalendarOffIcon /></Empty.Media>
			<Empty.Title>{m.portal_nothing_planned()}</Empty.Title>
		</Empty.Header>
	</Empty.Root>
{/each}
