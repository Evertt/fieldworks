<!--
	@component
	Gives an order one of the tenant's own statuses, with a note: in the office, and by an engineer
	in their app. `form` is the remote function of whoever gives it.
-->
<script lang="ts">
	import type { Snippet } from "svelte";

	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";

	import type { giveFieldStatus, giveOrderStatus } from "./progress.remote.ts";

	let {
		form,
		orderId,
		choices,
		trigger,
		open = $bindable(false),
	}: {
		form: ReturnType<(typeof giveOrderStatus | typeof giveFieldStatus)["for"]>;
		orderId: number;
		choices: { id: number; name: string }[];
		/** The button that opens it, if it's not opened from outside (`open`); spread `props` on it. */
		trigger?: Snippet<[Record<string, unknown>]>;
		open?: boolean;
	} = $props();
</script>

<FormDialog
	{form}
	title={m.automations_give_title()}
	description={m.automations_give_description()}
	hidden={{ orderId: String(orderId) }}
	reset
	done={m.automations_given()}
	class="sm:max-w-md"
	{trigger}
	bind:open
>
	<Field.FieldGroup>
		<SelectField
			field={form.fields.statusId}
			label={m.automations_status()}
			options={choices.map(({ id, name }) => ({ value: String(id), label: name }))}
			placeholder={m.automations_choose_status()}
		/>
		<TextField field={form.fields.note} label={m.automations_note()} multiline />
	</Field.FieldGroup>
</FormDialog>
