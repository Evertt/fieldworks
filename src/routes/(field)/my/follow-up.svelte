<script lang="ts">
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";
	import { currentDay } from "#lib/dates.ts";
	import { labelOptions } from "#lib/i18n/index.ts";
	import { offeredOrderTypes } from "#lib/orders/index.ts";
	import { getOrderTypes } from "#lib/orders/remotes.ts";

	import { followUp } from "./follow-up.remote.ts";
	let {
		kind,
		id,
		context,
		open = $bindable(false),
	}: { open?: boolean; kind: "unit" | "order"; id: number; context: string } = $props();
	const settings = $derived(await getOrderTypes());
	const types = $derived(offeredOrderTypes(settings));
	const form = $derived(followUp.for(kind + id));
	const fields = $derived(form.fields);
	let selected = $state("breakdown");
	const plan = $derived(types.some((type) => type === selected && settings[type]?.selfPlan));
</script>

<FormDialog
	bind:open
	{form}
	title={m.orders_follow_up()}
	description={context}
	hidden={{ id: String(id), kind }}
	done={m.orders_follow_saved()}
	reset
>
	{#snippet trigger(props)}<Button {...props} variant="outline">{m.orders_follow_up()}</Button
		>{/snippet}
	<Field.FieldGroup>
		<TextField field={fields.description} label={m.orders_field_description()} multiline />
		<SelectField
			field={fields.type}
			label={m.orders_field_type()}
			options={labelOptions("orderType", types)}
			value={selected}
			onchange={(value) => (selected = value)}
		/>
		{#if plan}
			<TextField
				field={fields.day}
				type="date"
				label={m.orders_field_scheduled_for()}
				value={currentDay().toString()}
				description={m.orders_plan_me()}
			/>
			<TextField field={fields.time} type="time" label={m.orders_field_time()} value="09:00" />
		{:else}<p class="text-sm text-muted-foreground">{m.orders_follow_pending()}</p>{/if}
	</Field.FieldGroup>
</FormDialog>
