<!--
	@component
	Plans an order without dragging: a dialog with its engineer, date and time. Calls `onscheduled`
	with the chosen day once the server has saved it. Open while the board's `history` entry is.
-->
<script lang="ts">
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import TextField from "#lib/components/form/text-field.svelte";
	import type { HistoryDialog } from "#lib/components/history-dialog.svelte.ts";
	import { toastChange } from "#lib/components/undo/undo-toast.ts";
	import { getTimeZone } from "#lib/dates.ts";
	import { AvailabilityWarning } from "#lib/engineers/components.ts";
	import { fittingFirst, engineerSpecialtyDisplay } from "#lib/engineers/index.ts";
	import { formatDate } from "#lib/i18n/index.ts";
	import { lastDayFrom, workerSpan } from "#lib/orders/index.ts";

	import { DEFAULT_TIME, parseDay } from "../board/board.ts";
	import { getSchedule, scheduleOrder } from "../schedule.remote.ts";

	type Schedule = Awaited<ReturnType<typeof getSchedule>>;

	let {
		order: latest,
		engineers,
		week,
		defaultDay,
		history,
		onscheduled,
	}: {
		order: Schedule["orders"][number];
		engineers: Schedule["engineers"];
		/** The board's week (`yyyy-mm-dd`), to refresh along with saving; without it, the page's queries. */
		week?: string;
		/** The day to suggest for an order without a date. */
		defaultDay: Temporal.PlainDate;
		/** The dialog's history entry, which its opener keeps (it's open while that's there). */
		history: HistoryDialog;
		onscheduled?: (day: Temporal.PlainDate) => void;
	} = $props();

	const shown = new ShownRecord(
		() => latest,
		() => history.open,
	);
	const order = $derived(shown.record);
	const form = $derived(scheduleOrder.for(shown.key));
	// When the order is planned now, on the user's clock.
	const scheduled = $derived(order.scheduledFor?.toZonedDateTimeISO(getTimeZone()));
	const started = $derived(
		parseDay(form.fields.day.value() ?? (scheduled?.toPlainDate() ?? defaultDay).toString()),
	);
	/** Its last day, if it takes several: it moves along with the first, until another is chosen. */
	const last = $derived(lastDayFrom(order, started));

	// Those who service the order's units' categories first, first unit first.
	const engineerOptions = $derived(
		fittingFirst(
			engineers.filter((engineer) => engineer.active),
			order.specialties,
		).map((engineer) => ({
			value: String(engineer.id),
			label: engineer.name,
			group: engineerSpecialtyDisplay[engineer.specialty].label,
		})),
	);

	/** The days the chosen engineer would work on it: those they have of their own, or all. */
	const theirs = $derived.by(() => {
		if (!started) return undefined;
		const until = parseDay(form.fields.until.value() ?? last);
		const job = {
			from: started,
			until: until && Temporal.PlainDate.compare(until, started) > 0 ? until : started,
		};
		return workerSpan(job, order.crew.find((member) => String(member.id) === chosen)?.days);
	});
	const chosen = $derived(form.fields.engineerId.value() ?? String(order.engineerId ?? ""));

	function saved(answer: typeof form.result, sentAt: number) {
		const day = parseDay(form.fields.day.value());
		toastChange(
			day
				? m.schedule_scheduled_for({ number: order.number, date: formatDate(day) })
				: m.schedule_scheduled({ number: order.number }),
			answer?.undo,
			{
				sentAt,
				final: answer?.final && [{ label: order.number, reason: answer.final }],
			},
		);
		// Before it closes, so it can leave the page from the dialog (see `historyDialog()`).
		if (day) onscheduled?.(day);
	}
</script>

<FormDialog
	{form}
	title={m.schedule_order({ number: order.number })}
	description="{order.customer.name}: {order.description}"
	submitLabel={m.schedule_submit()}
	hidden={{ version: shown.version, id: String(order.id) }}
	updates={week === undefined ? undefined : () => [getSchedule(week)]}
	ondone={saved}
	{history}
	class="sm:max-w-md"
>
	<Field.FieldGroup>
		<SelectField
			field={form.fields.engineerId}
			label={m.schedule_field_engineer()}
			placeholder={m.common_unassigned()}
			value={order.engineerId ? String(order.engineerId) : ""}
			options={engineerOptions}
		/>
		<div class="grid grid-cols-2 gap-4">
			<TextField
				field={form.fields.day}
				label={m.schedule_field_date()}
				type="date"
				value={(scheduled?.toPlainDate() ?? defaultDay).toString()}
			/>
			<TextField
				field={form.fields.time}
				label={m.schedule_field_time()}
				type="time"
				value={scheduled?.toPlainTime().toString({ smallestUnit: "minute" }) ?? DEFAULT_TIME}
			/>
		</div>
		<TextField
			field={form.fields.until}
			label={m.schedule_field_until()}
			description={m.schedule_field_until_description()}
			type="date"
			value={last}
		/>
		<AvailabilityWarning
			engineerId={chosen}
			day={theirs?.from.toString()}
			until={theirs?.until.toString()}
		/>
	</Field.FieldGroup>
</FormDialog>
