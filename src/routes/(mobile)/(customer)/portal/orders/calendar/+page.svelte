<!-- When someone comes: the customer's planned and done visits on a month, and those of a day (`?on=`). -->
<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import CalendarOffIcon from "@lucide/svelte/icons/calendar-off";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import MonthCalendar from "#lib/components/month-calendar.svelte";
	import { currentDay, isDay } from "#lib/dates.ts";
	import { formatLongDay } from "#lib/i18n/index.ts";
	import AppBar from "#lib/shells/app-bar.svelte";

	import { getPortalCalendar } from "../../customer.remote.ts";
	import OrderList from "../../order-list.svelte";

	const asked = $derived(page.url.searchParams.get("on") ?? undefined);
	const day = $derived(isDay(asked) ? Temporal.PlainDate.from(asked) : currentDay());
	const calendar = $derived(await getPortalCalendar(day.toString()));
	const counts = $derived(new Map(calendar.counts.map(({ on, count }) => [on, count])));
	const visits = $derived(calendar.visits);
	refreshOnActivity(() => getPortalCalendar(day.toString()).refresh(), { types: ["order"] });
</script>

<AppBar
	title={m.client_calendar()}
	back={{ href: resolve("/(mobile)/(customer)/portal/orders"), label: m.client_nav_orders() }}
/>

<MonthCalendar
	{day}
	{counts}
	href={(on) => `${resolve("/(mobile)/(customer)/portal/orders/calendar")}?on=${on.toString()}`}
/>

<section class="flex flex-col gap-2" aria-label={formatLongDay(day)}>
	<h2 class="section-label px-1">{formatLongDay(day)}</h2>
	{#if visits.length}
		<OrderList orders={visits} />
	{:else}
		<Empty.Root class="rounded-xl border bg-card">
			<Empty.Header>
				<Empty.Media variant="icon"><CalendarOffIcon /></Empty.Media>
				<Empty.Title>{m.client_calendar_nothing()}</Empty.Title>
			</Empty.Header>
		</Empty.Root>
	{/if}
</section>
