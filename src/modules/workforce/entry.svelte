<script lang="ts">
	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import NumberField from "#lib/components/form/number-field.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import TextField from "#lib/components/form/text-field.svelte";

	import { gapLabels } from "./activity.ts";
	import type { Entry, Sheet } from "./week.ts";
	import { registerTime, manageTime, deleteTime } from "./workforce.remote.ts";
	let {
		entry: latest,
		gap: suggested,
		engineerId,
		day,
		options,
	}: {
		engineerId?: number;
		entry?: Entry;
		gap?: { start: string; end: string };
		day: Temporal.PlainDate;
		options: Sheet["options"];
	} = $props();
	const shown = new ShownRecord(() => ({
		entry: latest,
		gap: suggested,
		version: latest?.version ?? 0,
	}));
	const entry = $derived(shown.record.entry);
	const gap = $derived(shown.record.gap);
	const removing = new ShownRecord(() => latest);
	const form = $derived(engineerId ? manageTime.for(shown.key) : registerTime.for(shown.key));
	const fields = $derived(form.fields);
	const key = $derived({
		engineerId: engineerId ? String(engineerId) : undefined,
		id: entry ? String(entry.id) : "",
		version: shown.version,
	});
	const title = $derived(entry ? m.workforce_edit() : gap ? m.workforce_gap() : m.workforce_add());
	const labeling = $derived(Boolean(gap || entry?.gap));
	let choice = $derived<string>(shown.record.entry?.gap ?? "");
	const undo = $derived(entry?.gap ? m.common_undo() : m.common_delete());
</script>

<FormDialog
	bind:open={shown.open}
	{form}
	hidden={key}
	{title}
	description={labeling ? m.workforce_gap_hint() : m.workforce_mode()}
	disabled={labeling && !choice}
	done={m.workforce_saved()}
	reset
>
	{#snippet trigger(props)}<Button
			{...props}
			variant={entry || gap ? "outline" : "default"}
			size={entry ? "sm" : "lg"}>{title}</Button
		>{/snippet}
	<Field.FieldGroup class="grid grid-cols-2 gap-3">
		{#if labeling}
			<SelectField
				class="col-span-2"
				field={fields.gap}
				label={m.workforce_gap_kind()}
				placeholder={entry ? undefined : m.workforce_gap_leave()}
				value={choice}
				onvalue={(value) => (choice = value)}
				options={Object.entries(gapLabels).map(([value, label]) => ({ value, label: label() }))}
			/>
		{/if}
		<TextField
			class={labeling ? "col-span-2" : undefined}
			field={fields.day}
			type="date"
			label={m.workforce_day()}
			value={day.toString()}
		/>
		{#if !labeling}<NumberField
				field={fields.minutes}
				label={m.workforce_minutes()}
				value={entry && !entry.start ? entry.minutes : null}
				min={0}
			/>
		{/if}<TextField
			field={fields.start}
			label={m.workforce_start()}
			type="time"
			value={entry?.start ?? gap?.start}
		/>
		<TextField
			field={fields.end}
			label={m.workforce_end()}
			type="time"
			value={entry?.end ?? gap?.end}
		/>
		{#if !labeling}<NumberField
				field={fields.travel}
				label={m.workforce_travel()}
				value={entry?.travel || null}
				min={0}
			/>
			<NumberField
				field={fields.distance}
				label={m.workforce_km()}
				value={entry?.distance || null}
				min={0}
			/>
			<SelectField
				class="col-span-2"
				field={fields.projectId}
				label={m.workforce_project()}
				placeholder={m.workforce_none()}
				value={entry?.projectId ? String(entry.projectId) : ""}
				options={options
					.filter((o) => !o.leave && (o.active || o.id === entry?.projectId))
					.map((o) => ({ value: String(o.id), label: o.name }))}
			/>
		{/if}<TextField
			class="col-span-2"
			field={fields.description}
			label={m.workforce_details()}
			value={entry?.description}
		/>
	</Field.FieldGroup>
</FormDialog>
{#if entry && !engineerId}
	<ConfirmDialog
		bind:open={removing.open}
		form={deleteTime.for(removing.key)}
		hidden={{ id: String(entry.id), version: removing.version }}
		title={entry.gap ? m.workforce_gap_remove() : m.workforce_remove()}
		confirmLabel={undo}
		destructive
		done={m.workforce_saved()}
	>
		{#snippet trigger(props)}<Button {...props} variant="ghost" size="sm">{undo}</Button>{/snippet}
	</ConfirmDialog>
{/if}
