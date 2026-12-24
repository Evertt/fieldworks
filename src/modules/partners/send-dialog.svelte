<!--
	@component
	Sends an order to a partner, with a message: its button and the dialog, on the partners card of an
	order's page, or in the page's "Add" row while the order was never sent.
-->
<script lang="ts">
	import HandshakeIcon from "@lucide/svelte/icons/handshake";

	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";

	import { type getShares, sendOrder } from "./partners.remote.ts";

	let {
		id,
		partners,
		offered = true,
	}: {
		id: number;
		/** Whether its button shows: without, the dialog stays to close as any other. */
		offered?: boolean;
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
	trigger={offered ? button : undefined}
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

{#snippet button(props: Record<string, unknown>)}
	<Button {...props} variant="outline" size="sm">
		<HandshakeIcon data-icon="inline-start" />
		{m.partnerships_send()}
	</Button>
{/snippet}
