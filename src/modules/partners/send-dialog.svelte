<!--
	@component
	Sends an order to a partner, with a message: from the partners card of an order's page, or from
	the page's "Add" row while the order was never sent.
-->
<script lang="ts">
	import type { Snippet } from "svelte";

	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";

	import { type getShares, sendOrder } from "./partners.remote.ts";

	let {
		id,
		partners,
		trigger,
		open = $bindable(false),
	}: {
		id: number;
		/** The button that opens it, if it's not opened from outside (`open`); spread `props` on it. */
		trigger?: Snippet<[Record<string, unknown>]>;
		open?: boolean;
	} & Pick<Awaited<ReturnType<typeof getShares>>, "partners"> = $props();
	const send = $derived(sendOrder.for(String(id)));
</script>

<FormDialog
	form={send}
	title={m.partnerships_send()}
	description={m.partnerships_share_help()}
	submitLabel={m.partnerships_send()}
	hidden={{ orderId: String(id) }}
	done={m.partnerships_done()}
	reset
	{trigger}
	bind:open
>
	<div class="grid gap-4">
		<SelectField
			field={send.fields.partnerId}
			label={m.partnerships_partner()}
			options={partners}
			placeholder={m.partnerships_partner()}
		/>
		<TextField field={send.fields.message} label={m.partnerships_message()} multiline />
	</div>
</FormDialog>
