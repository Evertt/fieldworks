<script lang="ts">
	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import NumberField from "#lib/components/form/number-field.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";

	import type { Entry, Sheet } from "./week.ts";
	import { registerTime, manageTime, deleteTime } from "./workforce.remote.ts";
	let {
		entry,
		engineerId,
		day,
		options,
	}: { engineerId?: number; entry?: Entry; day: Temporal.PlainDate; options: Sheet["options"] } =
		$props();
	const form = $derived(
		engineerId
			? manageTime.for(engineerId + "-" + (entry?.id ?? "add"))
			: registerTime.for(String(entry?.id ?? "add")),
	);
	const fields = $derived(form.fields);
	const key = $derived({
		engineerId: engineerId ? String(engineerId) : undefined,
		id: entry ? String(entry.id) : "",
		revision: entry ? String(entry.revision) : undefined,
	});
	const title = $derived(entry ? m.workforce_edit() : m.workforce_add());
</script>

<FormDialog
	{form}
	hidden={key}
	{title}
	description={m.workforce_mode()}
	done={m.workforce_saved()}
	reset
	class="max-h-[90dvh] overflow-y-auto"
>
	{#snippet trigger(props)}<Button
			{...props}
			variant={entry ? "outline" : "default"}
			size={entry ? "sm" : "lg"}>{title}</Button
		>{/snippet}
	<Field.FieldGroup class="grid grid-cols-2 gap-3">
		<TextField field={fields.day} type="date" label={m.workforce_day()} value={day.toString()} />
		<NumberField
			field={fields.minutes}
			label={m.workforce_minutes()}
			value={entry && !entry.start ? entry.minutes : null}
			min={0}
		/>
		<TextField field={fields.start} label={m.workforce_start()} type="time" value={entry?.start} />
		<TextField field={fields.end} label={m.workforce_end()} type="time" value={entry?.end} />
		<NumberField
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
		<TextField
			class="col-span-2"
			field={fields.description}
			label={m.workforce_details()}
			value={entry?.description}
		/>
	</Field.FieldGroup>
</FormDialog>
{#if entry && !engineerId}
	<ConfirmDialog
		form={deleteTime.for(String(entry.id))}
		hidden={key}
		title={m.workforce_remove()}
		confirmLabel={m.common_delete()}
		destructive
		done={m.workforce_saved()}
	>
		{#snippet trigger(props)}<Button {...props} variant="ghost" size="sm"
				>{m.common_delete()}</Button
			>{/snippet}
	</ConfirmDialog>
{/if}
