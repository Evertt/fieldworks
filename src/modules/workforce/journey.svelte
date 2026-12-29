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
	const shown = new ShownRecord(() => ({ ...leg, day, version: leg.actual?.version }));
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
	function journeySource(actual: Leg["actual"]) {
		if (!actual) return m.workforce_stated();
		if (actual.source === "skipped") return m.workforce_skipped();
		if (actual.source === "company") return m.workforce_company_travel();
		if (actual.minutes === null)
			return actual.companyMinutes !== null
				? m.workforce_company_time()
				: m.workforce_stated_time();
		if (actual.distance === null)
			return actual.companyDistance !== null
				? m.workforce_company_distance()
				: m.workforce_stated_distance();
		return m.workforce_actual();
	}
	const figures = (minutes: number, distance: number) =>
		formatMinutes(minutes) + " · " + formatKilometres(distance);
	const clock = (instant?: Temporal.Instant | null) =>
		instant?.toZonedDateTimeISO(getTimeZone()).toPlainTime().toString({ smallestUnit: "minute" });
	const company = $derived(record.actual?.companyMinutes != null);
	const reset = $derived(
		removing.record?.companyMinutes != null ? m.workforce_company_reset() : m.workforce_reset(),
	);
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
			{journeySource(leg.actual)}
		</p>
	</div>
	{#if own}
		<FormDialog
			bind:open={shown.open}
			{form}
			title={title(record)}
			description={(company ? m.workforce_company_hint : m.workforce_journey_hint)({
				figures: figures(record.statedMinutes, record.statedDistance),
			})}
			done={m.workforce_saved()}
			reset
			hidden={{
				entryId: String(record.entryId),
				entryVersion: String(record.entryVersion),
				leg: record.leg,
				day: record.day.toString(),
				version: shown.version,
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
		{#if removing.record && removing.record.source !== "company"}
			<ConfirmDialog
				bind:open={removing.open}
				form={deleteJourney.for(removing.key)}
				hidden={{
					id: String(removing.record.id),
					version: removing.version,
					entryVersion: String(removing.record.entryVersion),
				}}
				title={reset}
				description={m.workforce_reset_hint({
					figures: figures(removing.record.statedMinutes, removing.record.statedDistance),
				})}
				confirmLabel={reset}
				done={m.workforce_saved()}
			>
				{#snippet trigger(props)}<Button {...props} variant="ghost" class="min-h-11">{reset}</Button
					>{/snippet}
			</ConfirmDialog>
		{/if}
	{/if}
</div>
