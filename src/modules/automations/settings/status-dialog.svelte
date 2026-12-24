<!--
	@component
	Adds a status to the tenant's own, or edits one: its name and colour, whether it can be given,
	and who else than the office uses it.
-->
<script lang="ts">
	import CheckboxField from "#lib/components/form/checkbox-field.svelte";
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";

	import { automationLabels } from "../labels.ts";
	import { statusTones } from "../model.ts";
	import { addStatus, editStatus, type getAutomationSettings } from "./settings.remote.ts";

	let {
		status,
		open = $bindable(false),
	}: {
		/** The status to edit; a new one if not given. */
		status?: Awaited<ReturnType<typeof getAutomationSettings>>["statuses"][number];
		open?: boolean;
	} = $props();

	const form = $derived(status ? editStatus.for(String(status.id)) : addStatus);
	const fields = $derived(form.fields);
</script>

<FormDialog
	{form}
	title={status ? status.name : m.automations_status_new()}
	hidden={status ? { id: String(status.id) } : {}}
	reset={!status}
	done={m.automations_saved()}
	class="sm:max-w-md"
	bind:open
>
	<Field.FieldGroup>
		<TextField
			field={fields.name}
			label={m.automations_status_name()}
			value={status?.name}
			placeholder={m.automations_status_example()}
			autocomplete="off"
		/>
		<SelectField
			field={fields.tone}
			label={m.automations_status_tone()}
			value={status?.tone ?? "info"}
			options={automationLabels.labelOptions("statusTone", statusTones)}
			description={m.automations_status_tone_description()}
		/>
		<CheckboxField
			field={fields.active}
			label={m.automations_status_active()}
			checked={status?.active ?? true}
		/>
		<CheckboxField
			field={fields.engineers}
			label={m.automations_status_engineers()}
			checked={status?.engineers}
		/>
		<CheckboxField
			field={fields.customers}
			label={m.automations_status_customers()}
			checked={status?.customers}
			description={m.automations_status_customers_description()}
		/>
	</Field.FieldGroup>
</FormDialog>
