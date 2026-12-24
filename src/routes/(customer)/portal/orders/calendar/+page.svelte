<!-- When someone comes: the customer's planned and done visits on a month, and those of a day (`?on=`). -->
<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import CalendarOffIcon from "@lucide/svelte/icons/calendar-off";

	import AppBar from "#lib/client/app-bar.svelte";
	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import MonthCalendar from "#lib/components/month-calendar.svelte";
	import { currentDay, dayOf, isDay } from "#lib/dates.ts";
	import { formatLongDay } from "#lib/i18n/index.ts";

	import { getPortalOrders } from "../../client.remote.ts";
	import OrderList from "../../order-list.svelte";

	const orders = $derived(await getPortalOrders());
	const asked = $derived(page.url.searchParams.get("on") ?? undefined);
	const day = $derived(isDay(asked) ? Temporal.PlainDate.from(asked) : currentDay());
	const byDay = $derived(
		Map.groupBy(
			orders.filter((order) => order.scheduledFor && order.status !== "cancelled"),
			(order) => dayOf(order.scheduledFor!).toString(),
		),
	);
	const counts = $derived(new Map([...byDay].map(([on, { length }]) => [on, length])));
	const visits = $derived(byDay.get(day.toString()) ?? []);

	refreshOnActivity(() => getPortalOrders().refresh(), { types: ["order"] });
</script>

<AppBar
	title={m.client_calendar()}
	back={{ href: resolve("/(customer)/portal/orders"), label: m.client_nav_orders() }}
/>

<MonthCalendar
	{day}
	{counts}
	href={(on) => `${resolve("/(customer)/portal/orders/calendar")}?on=${on.toString()}`}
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
