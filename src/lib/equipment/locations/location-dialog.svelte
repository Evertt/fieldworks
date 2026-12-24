<!--
	@component
	Adds a location to a site, or renames (and describes) one of a site's locations.
-->
<script lang="ts">
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import TextField from "#lib/components/form/text-field.svelte";

	import { addLocation, editLocation } from "./locations.remote.ts";

	let {
		siteId,
		location: latest,
		open = $bindable(false),
	}: {
		/** The site a new location is for. */
		siteId: number;
		/** The location to edit; a new one if not given. */
		location?: {
			version?: number;
			id: number;
			name: string;
			building?: string | null;
			description: string | null;
		};
		open?: boolean;
	} = $props();

	const shown = new ShownRecord(
		() => latest,
		() => open,
	);
	const location = $derived(shown.record);
	const form = $derived(location ? editLocation.for(shown.key) : addLocation.for(shown.key));
	const fields = $derived(form.fields);
</script>

<FormDialog
	{form}
	title={location
		? m.equipment_location_edit_title({ name: location.name })
		: m.equipment_location_new_title()}
	description={m.equipment_location_dialog_description()}
	submitLabel={m.equipment_location_save()}
	hidden={location
		? { id: String(location.id), version: shown.version }
		: { siteId: String(siteId) }}
	reset={!location}
	done={m.equipment_location_saved()}
	class="sm:max-w-lg"
	bind:open
>
	<Field.FieldGroup>
		<TextField
			field={fields.building}
			label={m.equipment_building()}
			value={location?.building}
			autocomplete="off"
		/>
		<TextField
			field={fields.name}
			label={m.equipment_location_field_name()}
			value={location?.building
				? location.name.slice(location.building.length + 3)
				: location?.name}
			autocomplete="off"
			description={m.equipment_location_field_name_description()}
		/>
		<TextField
			field={fields.description}
			label={m.equipment_location_field_description()}
			value={location?.description}
			multiline
			description={m.equipment_location_field_description_description()}
		/>
	</Field.FieldGroup>
</FormDialog>
