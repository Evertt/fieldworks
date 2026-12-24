<!--
	@component
	A "Move stock" button opening a dialog that moves some of a material from one of its places to
	another, e.g. from the warehouse into an engineer's van.
-->
<script lang="ts">
	import ArrowRightLeftIcon from "@lucide/svelte/icons/arrow-right-left";

	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import NumberField from "#lib/components/form/number-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";

	import { materialLabels } from "../labels.ts";
	import { type MaterialUnit, quantityStep } from "../model.ts";
	import PlaceField from "../ui/place-field.svelte";
	import { relocateStock } from "./stock.remote.ts";

	let {
		material,
		places,
	}: {
		material: { id: number; name: string; unit: MaterialUnit };
		places: { id: number; name: string; active: boolean }[];
	} = $props();

	const open = $derived(places.filter((place) => place.active));
</script>

<FormDialog
	form={relocateStock}
	title={m.materials_move_title({ name: material.name })}
	description={m.materials_move_description()}
	submitLabel={m.materials_move_submit()}
	hidden={{ id: String(material.id) }}
	reset
	done={m.materials_move_done()}
>
	{#snippet trigger(props)}
		<Button {...props} variant="outline">
			<ArrowRightLeftIcon data-icon="inline-start" />
			{m.materials_move_button()}
		</Button>
	{/snippet}
	<Field.FieldGroup>
		<PlaceField field={relocateStock.fields.from} label={m.materials_move_from()} {places} />
		<PlaceField
			field={relocateStock.fields.to}
			label={m.materials_place_to()}
			places={open}
			value={String(open[0]?.id ?? "")}
		/>
		<NumberField
			field={relocateStock.fields.quantity}
			label={m.materials_receive_quantity({
				unit: materialLabels.label("materialUnitSymbol", material.unit),
			})}
			min={quantityStep(material.unit)}
			step={quantityStep(material.unit)}
		/>
		<TextField field={relocateStock.fields.note} label={m.materials_receive_note()} />
	</Field.FieldGroup>
</FormDialog>
