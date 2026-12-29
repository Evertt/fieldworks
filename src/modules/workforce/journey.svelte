<script lang="ts">
	import CheckboxField from "#lib/components/form/checkbox-field.svelte";
	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import NumberField from "#lib/components/form/number-field.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import TextField from "#lib/components/form/text-field.svelte";
	import { getTimeZone } from "#lib/dates.ts";
	import { formatKilometres, formatMinutes } from "#lib/i18n/index.ts";

	import type { Leg } from "./week.ts";
	import { confirmJourney, deleteJourney } from "./workforce.remote.ts";

	let { leg, day, own }: { leg: Leg; day: Temporal.PlainDate; own: boolean } = $props();
	const shown = new ShownRecord(() => ({ ...leg, day }));
	const removing = new ShownRecord(
		() =>
			leg.actual && {
				...leg.actual,
				entryVersion: leg.entryVersion,
				statedMinutes: leg.statedMinutes,
				statedDistance: leg.statedDistance,
			},
	);
	const record = $derived(shown.record);
	const form = $derived(confirmJourney.for(shown.key));
	const title = (leg: Leg) =>
		leg.leg === "outbound"
			? m.workforce_outbound()
			: leg.depot
				? m.workforce_return_to({ name: leg.depot })
				: m.workforce_return();
	const figures = (minutes: number, distance: number) =>
		formatMinutes(minutes) + " · " + formatKilometres(distance);
	const clock = (instant?: Temporal.Instant | null) =>
		instant?.toZonedDateTimeISO(getTimeZone()).toPlainTime().toString({ smallestUnit: "minute" });
	let skip = $derived(record.actual?.source === "skipped");
</script>

<div
	class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"
	data-journey={leg.leg}
	data-entry={leg.entryId}
>
	<div class="mr-auto min-w-0 wrap-anywhere">
		{title(leg)} · {figures(leg.minutes, leg.distance)}
		<p class="text-xs text-muted-foreground">
			{leg.actual
				? leg.actual.source === "skipped"
					? m.workforce_skipped()
					: leg.actual.minutes === null
						? m.workforce_stated_time()
						: leg.actual.distance === null
							? m.workforce_stated_distance()
							: m.workforce_actual()
				: m.workforce_stated()}
		</p>
	</div>
	{#if own}
		<FormDialog
			bind:open={shown.open}
			{form}
			title={title(record)}
			description={m.workforce_journey_hint({
				figures: figures(record.statedMinutes, record.statedDistance),
			})}
			done={m.workforce_saved()}
			reset
			hidden={{
				entryId: String(record.entryId),
				entryVersion: String(record.entryVersion),
				leg: record.leg,
				day: record.day.toString(),
				version: String(record.actual?.version ?? 0),
				id: record.actual ? String(record.actual.id) : "",
			}}
		>
			{#snippet trigger(props)}<Button {...props} variant="outline" class="min-h-11"
					>{m.workforce_correct_travel()}</Button
				>{/snippet}
			{#key shown.key}
				<Field.FieldGroup class="gap-4">
					{#if record.declared}
						<CheckboxField
							field={form.fields.skip}
							label={m.workforce_skipped()}
							checked={skip}
							onvalue={(checked) => (skip = checked)}
						/>
					{/if}
					{#if !skip}
						<div class="grid grid-cols-2 gap-3">
							<NumberField
								field={form.fields.minutes}
								label={m.workforce_travel()}
								min={0}
								max={1440}
								value={record.actual?.minutes}
							/>
							<NumberField
								field={form.fields.distance}
								label={m.workforce_km()}
								min={0}
								max={5000}
								value={record.actual?.distance}
							/>
							<TextField
								field={form.fields.start}
								label={m.workforce_start()}
								type="time"
								value={clock(record.actual?.startedAt)}
							/>
							<TextField
								field={form.fields.end}
								label={m.workforce_end()}
								type="time"
								value={clock(record.actual?.endedAt)}
							/>
						</div>
					{/if}
				</Field.FieldGroup>
			{/key}
		</FormDialog>
		{#if removing.record}
			<ConfirmDialog
				bind:open={removing.open}
				form={deleteJourney.for(removing.key)}
				hidden={{
					id: String(removing.record.id),
					version: removing.version,
					entryVersion: String(removing.record.entryVersion),
				}}
				title={m.workforce_reset()}
				description={m.workforce_reset_hint({
					figures: figures(removing.record.statedMinutes, removing.record.statedDistance),
				})}
				confirmLabel={m.workforce_reset()}
				done={m.workforce_saved()}
			>
				{#snippet trigger(props)}<Button {...props} variant="ghost" class="min-h-11"
						>{m.workforce_reset()}</Button
					>{/snippet}
			</ConfirmDialog>
		{/if}
	{/if}
</div>
