<!--
	@component
	An order in a few fields, for a customer who calls: what it's about and, if it's known already,
	who comes when. The office's form has the rest. `onmade` gets its number.
-->
<script lang="ts">
	import PlusIcon from "@lucide/svelte/icons/plus";

	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";
	import { AvailabilityWarning } from "#lib/engineers/components.ts";
	import { unitTitle } from "#lib/equipment/index.ts";
	import { labelOptions } from "#lib/i18n/index.ts";
	import { orderPriorities } from "#lib/models.ts";
	import { offeredOrderTypes } from "#lib/orders/index.ts";
	import { getAssignableEngineers, getOrderTypes } from "#lib/orders/remotes.ts";

	import { orderFromPhone } from "../../planner.remote.ts";

	let {
		customer,
		onmade,
	}: {
		customer: {
			id: number;
			name: string;
			equipment: {
				id: number;
				name: string | null;
				manufacturer: string;
				model: string;
				serialNumber: string;
			}[];
		};
		onmade: (number: string) => void;
	} = $props();

	const [settings, engineers] = $derived(
		await Promise.all([getOrderTypes(), getAssignableEngineers()]),
	);
	const form = $derived(orderFromPhone.for(String(customer.id)));
	const fields = $derived(form.fields);
</script>

<FormDialog
	{form}
	title={m.portal_planner_new_order()}
	description={customer.name}
	hidden={{ id: String(customer.id) }}
	done={m.portal_planner_created()}
	ondone={(number) => number && onmade(number)}
	reset
>
	{#snippet trigger(props)}
		<Button {...props} size="lg" class="h-12 w-full text-base">
			<PlusIcon data-icon="inline-start" />
			{m.portal_planner_new_order()}
		</Button>
	{/snippet}
	<Field.FieldGroup>
		<TextField field={fields.description} label={m.orders_field_description()} multiline />
		{#if customer.equipment.length}
			<SelectField
				field={fields.equipmentId}
				label={m.portal_equipment()}
				placeholder={m.portal_new_installation()}
				options={customer.equipment.map((unit) => ({
					value: String(unit.id),
					label: `${unitTitle(unit)} (${unit.serialNumber})`,
				}))}
			/>
		{/if}
		<SelectField
			field={fields.type}
			label={m.orders_field_type()}
			options={labelOptions("orderType", offeredOrderTypes(settings))}
			value={offeredOrderTypes(settings)[0]}
		/>
		<SelectField
			field={fields.priority}
			label={m.orders_field_priority()}
			options={labelOptions("orderPriority", orderPriorities)}
			value="normal"
		/>
		<SelectField
			field={fields.engineerId}
			label={m.orders_accept_engineer()}
			placeholder={m.orders_accept_no_engineer()}
			options={engineers.map((each) => ({ value: String(each.id), label: each.name }))}
		/>
		<TextField
			field={fields.day}
			label={m.orders_accept_day()}
			type="date"
			description={m.portal_planner_later()}
		/>
		<TextField field={fields.time} label={m.orders_accept_time()} type="time" />
		<AvailabilityWarning engineerId={fields.engineerId.value()} day={fields.day.value()} />
	</Field.FieldGroup>
</FormDialog>
