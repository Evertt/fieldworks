<!--
	@component
	The schedule's button for an order's next step, at the top of its page (`orders.next`,
	`#lib/orders/extensions.ts`): plans an order that has no engineer or date yet, or moves one that
	has, in the board's own dialog. Nothing once the engineer set out.
-->
<script lang="ts">
	import CalendarPlusIcon from "@lucide/svelte/icons/calendar-plus";

	import { refreshOnRecordChange } from "#lib/components/activity/change-feed.svelte.ts";
	import { historyDialog } from "#lib/components/history-dialog.svelte.ts";
	import { currentDay } from "#lib/dates.ts";
	import type { OrderStatus } from "#lib/models.ts";

	import ScheduleDialog from "../../form/schedule-dialog.svelte";
	import { getScheduleOrder } from "../../schedule.remote.ts";

	let { number, id, status }: { number: string; id: number; status: OrderStatus } = $props();

	const isPlannable = (status: OrderStatus) => status === "quote" || status === "scheduled";
	const plannable = $derived(isPlannable(status));
	const data = $derived(plannable ? await getScheduleOrder(number) : undefined);
	refreshOnRecordChange(
		() => plannable && { type: "order", id },
		() => getScheduleOrder(number).refresh(),
	);

	const dialog = historyDialog("schedule");
</script>

<!-- Its own answer may be newer than the page's: the engineer set out meanwhile. -->
{#if data && isPlannable(data.order.status)}
	<Button onclick={() => dialog.show(String(id))}>
		<CalendarPlusIcon data-icon="inline-start" />
		{data.order.engineerId && data.order.scheduledFor ? m.schedule_replan() : m.schedule_plan()}
	</Button>
	<ScheduleDialog
		order={data.order}
		engineers={data.engineers}
		defaultDay={currentDay()}
		history={dialog}
	/>
{/if}
