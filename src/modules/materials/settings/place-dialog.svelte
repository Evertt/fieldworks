<!--
	@component
	Adds a place that keeps stock, or edits one: its name, whose van it is, and whether it's in use.
-->
<script lang="ts">
	import CheckboxField from "#lib/components/form/checkbox-field.svelte";
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import TextField from "#lib/components/form/text-field.svelte";

	import { type getPlaceSettings, storePlace } from "./places.remote.ts";

	type Settings = Awaited<ReturnType<typeof getPlaceSettings>>;
	let {
		place: latest,
		engineers,
		open = $bindable(false),
	}: {
		/** The place to edit; a new one if not given. */
		place?: Settings["places"][number];
		engineers: Settings["engineers"];
		open?: boolean;
	} = $props();

	const shown = new ShownRecord(
		() => latest,
		() => open,
	);
	const place = $derived(shown.record);
	const form = $derived(storePlace.for(shown.key));
	const fields = $derived(form.fields);
</script>

<FormDialog
	{form}
	title={place ? m.materials_place_edit({ name: place.name }) : m.materials_place_new()}
	hidden={{ id: place ? String(place.id) : undefined, version: shown.version }}
	reset={!place}
	done={m.materials_place_saved()}
	class="sm:max-w-md"
	bind:open
>
	<Field.FieldGroup>
		<TextField
			field={fields.name}
			label={m.materials_place_name()}
			value={place?.name}
			placeholder={m.materials_place_example()}
			autocomplete="off"
		/>
		<SelectField
			field={fields.engineerId}
			label={m.materials_place_engineer()}
			value={place?.engineerId ? String(place.engineerId) : ""}
			options={[
				{ value: "", label: m.materials_place_shared() },
				...engineers.map(({ id, name }) => ({ value: String(id), label: name })),
			]}
			description={m.materials_place_engineer_description()}
		/>
		<CheckboxField
			field={fields.active}
			label={m.materials_place_active()}
			checked={place?.active ?? true}
		/>
	</Field.FieldGroup>
</FormDialog>
