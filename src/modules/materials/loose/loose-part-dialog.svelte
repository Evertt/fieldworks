<!--
	@component
	Adds a part that isn't in the catalogue to an order, or changes one (`part`). With `priced` (the
	office) it also asks what one costs.
-->
<script lang="ts">
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import MoneyField from "#lib/components/form/money-field.svelte";
	import NumberField from "#lib/components/form/number-field.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import TextField from "#lib/components/form/text-field.svelte";

	import { unitOptions } from "../display.ts";
	import type { MaterialUnit } from "../model.ts";
	import type { saveFieldPart, saveOfficePart } from "./loose-parts.remote.ts";

	let {
		orderId,
		save,
		part: latest = {},
		priced = false,
		open = $bindable(false),
	}: {
		orderId: number;
		save: typeof saveOfficePart | typeof saveFieldPart;
		/** The part to change (with its `id`), or what a new one starts with. */
		part?: {
			id?: number;
			version?: number;
			name?: string;
			quantity?: number;
			unit?: MaterialUnit;
			unitPrice?: number | null;
		};
		priced?: boolean;
		open?: boolean;
	} = $props();

	const shown = new ShownRecord(
		() => latest,
		() => open,
	);
	const part = $derived(shown.record);
	const form = $derived(save.for(shown.key));
	const fields = $derived(form.fields);
</script>

<FormDialog
	{form}
	title={part.id ? m.materials_loose_edit_title() : m.materials_loose_add_first()}
	hidden={{
		orderId: String(orderId),
		id: part.id ? String(part.id) : "",
		version: shown.version,
	}}
	done={m.materials_loose_saved()}
	class="sm:max-w-md"
	bind:open
>
	<Field.FieldGroup>
		<TextField
			field={fields.name}
			label={m.materials_loose_name()}
			value={part.name}
			placeholder={m.materials_loose_name_example()}
			autocomplete="off"
		/>
		<div class="grid grid-cols-2 gap-4">
			<NumberField
				field={fields.quantity}
				label={m.materials_portal_quantity()}
				value={part.quantity ?? 1}
				min={0}
				step={0.01}
			/>
			<SelectField
				field={fields.unit}
				label={m.materials_unit()}
				value={part.unit ?? "pcs"}
				options={unitOptions}
			/>
		</div>
		{#if priced}
			<MoneyField
				field={fields.unitPrice}
				label={m.materials_loose_price()}
				cents={part.unitPrice}
				description={m.materials_loose_price_description()}
			/>
		{/if}
	</Field.FieldGroup>
</FormDialog>
