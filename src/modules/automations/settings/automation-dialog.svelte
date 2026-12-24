<!--
	@component
	Adds an automation to the tenant's, or edits one: when it's set off, for which orders, and what it
	does (a mail, a status, an alert).
-->
<script lang="ts">
	import CheckboxField from "#lib/components/form/checkbox-field.svelte";
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import NumberField from "#lib/components/form/number-field.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";
	import { label, labelOptions } from "#lib/i18n/index.ts";
	import { orderPriorities, orderStatuses, orderTypes } from "#lib/models.ts";

	import { automationLabels } from "../labels.ts";
	import { dateFields, MAX_DAYS } from "../model.ts";
	import { variables } from "../template.ts";
	import { addAutomation, editAutomation, type getAutomationSettings } from "./settings.remote.ts";
	import { whenOf } from "./when.ts";

	type Settings = Awaited<ReturnType<typeof getAutomationSettings>>;

	let {
		automation,
		statuses,
		open = $bindable(false),
	}: {
		/** The automation to edit; a new one if not given. */
		automation?: Settings["automations"][number];
		statuses: Settings["statuses"];
		open?: boolean;
	} = $props();

	const form = $derived(automation ? editAutomation.for(String(automation.id)) : addAutomation);
	const fields = $derived(form.fields);
	const initial = $derived(automation ? whenOf(automation) : "order:scheduled");
	const when = $derived(fields.when.value() ?? initial);
	const own = $derived(statuses.map(({ id, name }) => ({ value: String(id), label: name })));
	const occasions = $derived([
		...orderStatuses.map((status) => ({
			value: `order:${status}`,
			label: label("orderStatus", status),
			group: m.automations_when_order(),
		})),
		...own.map(({ value, label }) => ({
			value: `status:${value}`,
			label,
			group: m.automations_when_status(),
		})),
		...dateFields.map((field) => ({
			value: `date:${field}`,
			label: automationLabels.label("dateField", field),
			group: m.automations_when_date(),
		})),
	]);
</script>

<FormDialog
	{form}
	title={automation ? automation.name : m.automations_new()}
	hidden={automation ? { id: String(automation.id) } : {}}
	reset={!automation}
	done={m.automations_saved()}
	class="max-h-[90svh] overflow-y-auto sm:max-w-2xl"
	bind:open
>
	<Field.FieldGroup>
		<TextField
			field={fields.name}
			label={m.automations_field_name()}
			value={automation?.name}
			autocomplete="off"
		/>
		<CheckboxField
			field={fields.enabled}
			label={m.automations_field_enabled()}
			checked={automation?.enabled ?? true}
		/>
		<SelectField
			field={fields.when as never}
			label={m.automations_field_when()}
			value={initial}
			options={occasions}
		/>
		{#if when.startsWith("date:")}
			<div class="grid gap-4 sm:grid-cols-2">
				<NumberField
					field={fields.days}
					label={m.automations_field_days()}
					value={Math.abs(automation?.days ?? 1)}
					min={0}
					max={MAX_DAYS}
					step={1}
				/>
				<SelectField
					field={fields.direction}
					label={m.automations_field_direction()}
					value={automation && automation.days >= 0 ? "after" : "before"}
					options={[
						{ value: "before", label: m.automations_before() },
						{ value: "after", label: m.automations_after() },
					]}
				/>
			</div>
		{/if}
		<div class="grid gap-4 sm:grid-cols-2">
			<SelectField
				field={fields.onlyType}
				label={m.automations_field_type()}
				placeholder={m.automations_all()}
				value={automation?.onlyType}
				options={labelOptions("orderType", orderTypes)}
			/>
			<SelectField
				field={fields.onlyPriority}
				label={m.automations_field_priority()}
				placeholder={m.automations_all()}
				value={automation?.onlyPriority}
				options={labelOptions("orderPriority", orderPriorities)}
			/>
		</div>
	</Field.FieldGroup>

	<Field.FieldSet>
		<Field.FieldLegend>{m.automations_mail()}</Field.FieldLegend>
		<Field.FieldGroup>
			<div class="grid gap-3 sm:grid-cols-3">
				<CheckboxField
					field={fields.toCustomer}
					label={m.automations_to_customer()}
					checked={automation?.toCustomer}
				/>
				<CheckboxField
					field={fields.toReporter}
					label={m.automations_to_reporter()}
					checked={automation?.toReporter}
				/>
				<CheckboxField
					field={fields.toEngineers}
					label={m.automations_to_engineers()}
					checked={automation?.toEngineers}
				/>
			</div>
			<TextField
				field={fields.address}
				type="email"
				label={m.automations_field_address()}
				value={automation?.address}
			/>
			<TextField
				field={fields.subject}
				label={m.automations_field_subject()}
				value={automation?.subject}
			/>
			<TextField
				field={fields.body}
				label={m.automations_field_body()}
				value={automation?.body}
				multiline
			/>
			<details class="text-sm text-muted-foreground">
				<summary class="cursor-pointer">{m.automations_variables()}</summary>
				<dl class="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
					{#each Object.entries(variables) as [name, meaning] (name)}
						<dt><code>{`{{${name}}}`}</code></dt>
						<dd>{meaning()}</dd>
					{/each}
				</dl>
			</details>
		</Field.FieldGroup>
	</Field.FieldSet>

	<Field.FieldSet>
		<Field.FieldLegend>{m.automations_and()}</Field.FieldLegend>
		<Field.FieldGroup>
			<SelectField
				field={fields.setStatusId}
				label={m.automations_field_set_status()}
				placeholder={m.automations_no_status()}
				value={automation?.setStatusId ? String(automation.setStatusId) : ""}
				options={own}
			/>
			<CheckboxField
				field={fields.alert}
				label={m.automations_field_alert()}
				checked={automation?.alert}
			/>
		</Field.FieldGroup>
	</Field.FieldSet>
</FormDialog>
