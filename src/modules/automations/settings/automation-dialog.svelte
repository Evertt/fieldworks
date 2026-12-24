<!--
	@component
	Adds an automation to the tenant's, or edits one: when it's set off, for which orders, and what it
	does (a mail, a status, an alert).
-->
<script lang="ts">
	import CheckboxField from "#lib/components/form/checkbox-field.svelte";
	import type { HiddenInputs } from "#lib/components/form/dialogs.svelte.ts";
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import NumberField from "#lib/components/form/number-field.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import TextField from "#lib/components/form/text-field.svelte";
	import { label } from "#lib/i18n/index.ts";
	import { orderPriorities, orderStatuses, orderTypes } from "#lib/models.ts";

	import { automationLabels } from "../labels.ts";
	import { dateFields, MAX_DAYS } from "../model.ts";
	import { variables } from "../template.ts";
	import { addAutomation, editAutomation, type getAutomationSettings } from "./settings.remote.ts";
	import { whenOf } from "./when.ts";

	type Settings = Awaited<ReturnType<typeof getAutomationSettings>>;

	let {
		automation: latest,
		customers,
		statuses,
		open = $bindable(false),
	}: {
		/** The automation to edit; a new one if not given. */
		automation?: Settings["automations"][number];
		customers: Settings["customers"];
		statuses: Settings["statuses"];
		open?: boolean;
	} = $props();

	const shown = new ShownRecord(
		() => latest,
		() => open,
	);
	const automation = $derived(shown.record);
	const form = $derived(automation ? editAutomation.for(shown.key) : addAutomation.for(shown.key));
	const fields = $derived(form.fields);
	const initial = $derived(whenOf(automation?.trigger ?? { kind: "order", of: "scheduled" }));
	const days = $derived(
		automation?.trigger.kind === "date" ? automation.trigger.days : automation ? 0 : -1,
	);
	const when = $derived(fields.when.value() ?? initial);
	const own = $derived(statuses.map(({ id, name }) => ({ value: String(id), label: name })));
	const occasions = $derived([
		...orderStatuses.map((status) => ({
			value: whenOf({ kind: "order", of: status }),
			label: label("orderStatus", status),
			group: m.automations_when_order(),
		})),
		...statuses.map(({ id, name }) => ({
			value: whenOf({ kind: "status", of: id }),
			label: name,
			group: m.automations_when_status(),
		})),
		...dateFields.map((field) => ({
			value: whenOf({ kind: "date", of: field }),
			label: automationLabels.label("dateField", field),
			group: m.automations_when_date(),
		})),
	]);
</script>

<FormDialog
	{form}
	title={automation ? automation.name : m.automations_new()}
	hidden={(automation ? { id: String(automation.id), version: shown.version } : {}) as HiddenInputs<
		ReturnType<typeof editAutomation.for>
	>}
	reset={!automation}
	done={m.automations_saved()}
	class="sm:max-w-2xl"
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
			field={fields.when}
			label={m.automations_field_when()}
			value={initial}
			options={occasions}
		/>
		{#if when.startsWith("date:")}
			<div class="grid gap-4 sm:grid-cols-2">
				<NumberField
					field={fields.days}
					label={m.automations_field_days()}
					value={Math.abs(days)}
					min={0}
					max={MAX_DAYS}
					step={1}
				/>
				<SelectField
					field={fields.direction}
					label={m.automations_field_direction()}
					value={days >= 0 ? "after" : "before"}
					options={[
						{ value: "before", label: m.automations_before() },
						{ value: "after", label: m.automations_after() },
					]}
				/>
			</div>
		{/if}
		<Field.FieldDescription>{m.automations_filters()}</Field.FieldDescription>
		<div class="grid gap-4 sm:grid-cols-2">
			<Field.FieldSet>
				<Field.FieldLegend>{m.automations_field_type()}</Field.FieldLegend>
				{#each orderTypes as type (type)}
					<label class="flex items-center gap-2 text-sm"
						><input
							{...fields.onlyTypes.as(
								"checkbox",
								type,
								automation?.onlyTypes.includes(type) ?? false,
							)}
						/>{label("orderType", type)}</label
					>
				{/each}
			</Field.FieldSet>
			<Field.FieldSet>
				<Field.FieldLegend>{m.automations_field_priority()}</Field.FieldLegend>
				{#each orderPriorities as priority (priority)}
					<label class="flex items-center gap-2 text-sm"
						><input
							{...fields.onlyPriorities.as(
								"checkbox",
								priority,
								automation?.onlyPriorities.includes(priority) ?? false,
							)}
						/>{label("orderPriority", priority)}</label
					>
				{/each}
			</Field.FieldSet>
		</div>
		<details open={automation?.limitCustomers}>
			<summary class="cursor-pointer text-sm font-medium">{m.automations_customers()}</summary>
			{#if automation?.limitCustomers && !automation.customerIds.length}<p
					class="text-sm text-destructive"
				>
					{m.automations_no_customers()}
				</p>{/if}
			<div class="mt-2 grid max-h-48 gap-2 overflow-auto">
				{#each customers as customer (customer.id)}
					<label class="flex items-center gap-2 text-sm"
						><input
							{...fields.customerIds.as(
								"checkbox",
								String(customer.id),
								automation?.customerIds.includes(customer.id) ?? false,
							)}
						/>{customer.name} · {customer.code}</label
					>
				{/each}
			</div>
		</details>
	</Field.FieldGroup>

	<Field.FieldSet>
		<Field.FieldLegend>{m.automations_mail()}</Field.FieldLegend>
		<Field.FieldGroup>
			<div class="grid gap-3 sm:grid-cols-3">
				<CheckboxField
					field={fields.toCustomer}
					label={m.automations_to_customer()}
					checked={automation?.mail?.toCustomer}
				/>
				<CheckboxField
					field={fields.toReporter}
					label={m.automations_to_reporter()}
					checked={automation?.mail?.toReporter}
				/>
				<CheckboxField
					field={fields.toEngineers}
					label={m.automations_to_engineers()}
					checked={automation?.mail?.toEngineers}
				/>
			</div>
			<TextField
				field={fields.address}
				type="email"
				label={m.automations_field_address()}
				value={automation?.mail?.address}
			/>
			<TextField
				field={fields.subject}
				label={m.automations_field_subject()}
				value={automation?.draft.subject}
			/>
			<TextField
				field={fields.body}
				label={m.automations_field_body()}
				value={automation?.draft.body}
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
