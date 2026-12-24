<script lang="ts">
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import NumberField from "#lib/components/form/number-field.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import TextField from "#lib/components/form/text-field.svelte";
	import { currentDay } from "#lib/dates.ts";

	import type { Sheet } from "./week.ts";
	import { manageAbsence } from "./workforce.remote.ts";
	let {
		sheet,
		engineerId,
		row: latest,
		sick = false,
	}: {
		sheet: Sheet;
		engineerId: number;
		row?: Sheet["absences"][number]["row"];
		sick?: boolean;
	} = $props();
	const shown = new ShownRecord(() => latest);
	const row = $derived(shown.record);
	const title = $derived(
		row ? m.workforce_correct() : sick ? m.workforce_record_sick() : m.workforce_record_leave(),
	);
	const form = $derived(manageAbsence.for(shown.key));
	const options = $derived(
		sheet.options
			.filter((o) => o.leave && (o.active || o.id === row?.typeId))
			.map((o) => ({ value: String(o.id), label: o.name })),
	);
	const name = $derived(sheet.team.find((worker) => worker.id === engineerId)?.name);
</script>

{#if sick || options.length}
	<FormDialog
		bind:open={shown.open}
		{form}
		title={title + " · " + name}
		description={sick ? m.workforce_same_day() : m.workforce_approved_hint()}
		hidden={{
			id: row ? String(row.id) : "",
			engineerId: String(engineerId),
			version: shown.version,
		}}
		done={m.workforce_saved()}
		reset
	>
		{#snippet trigger(props)}<Button {...props} size="sm" variant="outline">{title}</Button
			>{/snippet}
		<Field.FieldGroup>
			{#if !sick}
				<SelectField
					field={form.fields.typeId}
					label={m.workforce_type()}
					{options}
					value={row ? String(row.typeId) : options[0].value}
				/>
			{/if}
			<TextField
				field={form.fields.start}
				label={m.workforce_from()}
				type="date"
				value={(row?.start ?? (sick ? currentDay() : sheet.start)).toString()}
			/>
			<TextField
				field={form.fields.end}
				label={sick ? m.workforce_back() : m.workforce_until()}
				type="date"
				value={(row?.kind === "sickness" ? row.firstDayBack : row?.lastDay)?.toString()}
			/>
			{#if !sick}<NumberField
					field={form.fields.minutes}
					label={m.workforce_minutes()}
					description={m.workforce_partial_help()}
					min={0}
					value={row?.minutes}
				/>{/if}
		</Field.FieldGroup>
	</FormDialog>
{/if}
