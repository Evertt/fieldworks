<!--
	@component
	Gives an order one of the tenant's own statuses, with a note: in the office, and by an engineer
	in their app. `form` is the remote function of whoever gives it.
-->
<script lang="ts">
	import TagIcon from "@lucide/svelte/icons/tag";

	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";

	import type { giveFieldStatus, giveOrderStatus } from "./progress.remote.ts";

	let {
		form,
		orderId,
		choices,
		size = "sm",
		label = m.automations_give(),
		offered = true,
	}: {
		form: ReturnType<(typeof giveOrderStatus | typeof giveFieldStatus)["for"]>;
		orderId: number;
		choices: { id: number; name: string }[];
		/** `lg` for a thumb. */
		size?: "sm" | "lg";
		/** The button's text. */
		label?: string;
		/** Whether its button shows: without, the dialog stays to close as any other. */
		offered?: boolean;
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
	trigger={offered ? button : undefined}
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

{#snippet button(props: Record<string, unknown>)}
	<Button {...props} variant="outline" {size} class={size === "lg" ? "h-12 w-full" : "self-start"}>
		<TagIcon data-icon="inline-start" />
		{label}
	</Button>
{/snippet}
