<!--
	@component
	Plans an order from the phone: who does it, on which day and at what time, with who's away. The
	button that opens it says whether it's planned already.
-->
<script lang="ts">
	import CalendarPlusIcon from "@lucide/svelte/icons/calendar-plus";

	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import TextField from "#lib/components/form/text-field.svelte";
	import { toastChange } from "#lib/components/undo/undo-toast.ts";
	import { currentDay, getTimeZone, isDay } from "#lib/dates.ts";
	import { AvailabilityWarning } from "#lib/engineers/components.ts";
	import { lastDayFrom } from "#lib/orders/index.ts";
	import { getAssignableEngineers } from "#lib/orders/remotes.ts";

	import { planFromPhone } from "./planner.remote.ts";

	let {
		order: latest,
	}: {
		order: {
			number: string;
			version: number;
			description: string;
			engineerId: number | null;
			scheduledFor: Temporal.Instant | null;
			scheduledUntil: Temporal.Instant | null;
		};
	} = $props();

	const shown = new ShownRecord(() => latest);
	const order = $derived(shown.record);
	const engineers = $derived(await getAssignableEngineers());
	const form = $derived(planFromPhone.for(shown.key));
	const planned = $derived(order.scheduledFor?.toZonedDateTimeISO(getTimeZone()));
	const day = $derived((planned?.toPlainDate() ?? currentDay()).toString());
	const chosenDay = $derived(form.fields.day.value() ?? day);
	const engineer = $derived(order.engineerId ? String(order.engineerId) : "");
</script>

<FormDialog
	bind:open={shown.open}
	{form}
	title={m.portal_planner_plan_order()}
	description="{order.number}: {order.description}"
	submitLabel={m.portal_planner_plan_order()}
	submitIcon={CalendarPlusIcon}
	hidden={{ number: order.number, version: shown.version }}
	ondone={(answer, sentAt) =>
		toastChange(m.portal_planner_planned({ number: order.number }), answer?.undo, {
			sentAt,
			final: answer?.final && [{ label: order.number, reason: answer.final }],
		})}
>
	{#snippet trigger(props)}
		<Button {...props} size="lg" class="h-12 w-full text-base">
			<CalendarPlusIcon data-icon="inline-start" />
			{planned && engineer ? m.portal_planner_replan() : m.portal_planner_plan_order()}
		</Button>
	{/snippet}
	<Field.FieldGroup>
		<SelectField
			field={form.fields.engineerId}
			label={m.orders_accept_engineer()}
			placeholder={m.orders_accept_no_engineer()}
			value={engineer}
			options={engineers.map((each) => ({ value: String(each.id), label: each.name }))}
		/>
		<TextField field={form.fields.day} label={m.orders_accept_day()} type="date" value={day} />
		<TextField
			field={form.fields.time}
			label={m.orders_accept_time()}
			type="time"
			value={planned?.toPlainTime().toString({ smallestUnit: "minute" }) ?? "08:00"}
		/>
		<AvailabilityWarning
			engineerId={form.fields.engineerId.value() ?? engineer}
			day={chosenDay}
			until={isDay(chosenDay) ? lastDayFrom(order, Temporal.PlainDate.from(chosenDay)) : undefined}
		/>
	</Field.FieldGroup>
</FormDialog>
