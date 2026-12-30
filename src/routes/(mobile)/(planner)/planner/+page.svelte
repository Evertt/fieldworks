<!-- What the planner has to do: accept reports, plan orders, and look at what wasn't finished. -->
<script lang="ts">
	import { resolve } from "$app/paths";
	import CalendarCheckIcon from "@lucide/svelte/icons/calendar-check";
	import PlusIcon from "@lucide/svelte/icons/plus";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import { currentDay } from "#lib/dates.ts";
	import { formatDate, formatDateTime, formatShortDay, formatTime } from "#lib/i18n/index.ts";
	import { engineerWorkStatuses } from "#lib/models.ts";

	import OrderCards from "./order-cards.svelte";
	import { getPlannerWork } from "./planner.remote.ts";

	const today = currentDay().toString();
	const yesterday = currentDay().subtract({ days: 1 }).toString();
	/** The office's list of orders, with the filters that come closest to a group's. */
	const orders = (filters: string) => `${resolve("/(app)/orders")}?${filters}`;
	/** In the app the time stands in a narrow column. */
	const moment = (at: Temporal.Instant) =>
		__MOBILE_BACKEND__ ? `${formatShortDay(at)}, ${formatTime(at)}` : formatDateTime(at);
	const work = $derived(await getPlannerWork(today));

	refreshOnActivity(() => getPlannerWork(today).refresh(), { types: ["order", "customer"] });
</script>

<svelte:head>
	<title>{m.portal_planner_to_do()}</title>
</svelte:head>

<div class="flex items-center justify-between gap-3">
	<h1 class="text-2xl font-semibold tracking-tight">{m.portal_planner_to_do()}</h1>
	<Button href={resolve("/(mobile)/(planner)/planner/new")}>
		<PlusIcon data-icon="inline-start" />
		{m.orders_new()}
	</Button>
</div>

<OrderCards
	title={m.portal_planner_accept()}
	orders={work.accept.list}
	total={work.accept.total}
	more={orders("status=awaiting_acceptance")}
	when={(order) => moment(order.createdAt)}
/>
<OrderCards
	title={m.portal_left_over()}
	orders={work.late.list}
	total={work.late.total}
	more={orders(`status=${engineerWorkStatuses.join(",")}&scheduled=..${yesterday}`)}
	when={(order) => order.scheduledFor && formatDate(order.scheduledFor)}
/>
<OrderCards
	title={m.portal_planner_plan()}
	orders={work.plan.list}
	total={work.plan.total}
	more={orders("status=quote,scheduled")}
	when={(order) => order.scheduledFor && moment(order.scheduledFor)}
/>

{#if !work.accept.total && !work.late.total && !work.plan.total}
	<Empty.Root class="border">
		<Empty.Header>
			<Empty.Media variant="icon"><CalendarCheckIcon /></Empty.Media>
			<Empty.Title>{m.portal_planner_done()}</Empty.Title>
		</Empty.Header>
	</Empty.Root>
{/if}
