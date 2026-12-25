<!--
	@component
	What the engineer recorded on an order in the field: the sign-off (the customer's signature and,
	since engineers sign too, the engineer's, with who in the office collected it) and work notes; and
	of a done order its work order, to open or mail. Nothing while there's none of it.
-->
<script lang="ts">
	import CheckboxField from "#lib/components/form/checkbox-field.svelte";
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import TextField from "#lib/components/form/text-field.svelte";

	import type { getOrder } from "../order.remote.ts";
	import NotesList from "../ui/notes-list.svelte";
	import SignOff from "../ui/sign-off.svelte";
	import WorkOrderLink from "../ui/work-order-link.svelte";
	import { resendSigned } from "./resend.remote.ts";

	type Order = Awaited<ReturnType<typeof getOrder>>;

	let {
		notes,
		signoff,
		id,
		email,
		version,
		done,
	}: Pick<Order, "notes"> & {
		signoff: Order["signoff"] | Order["unsigned"];
		id: number;
		email: string;
		version: number;
		done: boolean;
	} = $props();
	const shown = new ShownRecord(() => ({ version, id, email }));
	const form = $derived(resendSigned.for(shown.key));
	const fields = $derived(form.fields);
</script>

{#if signoff || notes.length || done}
	<Card.Root data-slot="work-report">
		<Card.Header>
			<Card.Title>{m.orders_report_title()}</Card.Title>
			<Card.Description>{m.orders_report_description()}</Card.Description>
		</Card.Header>
		<Card.Content class="flex flex-col gap-4">
			{#if signoff}
				<SignOff {signoff} />
			{/if}
			{#if done}
				<WorkOrderLink orderId={id} />
				<FormDialog
					bind:open={shown.open}
					{form}
					hidden={{
						id: String(shown.record.id),
						version: shown.version,
						address: shown.record.email,
					}}
					title={m.orders_mail_copy()}
					done={(sent) => (sent ? m.orders_mail_done() : m.orders_mail_failed())}
				>
					{#snippet trigger(props)}<Button {...props} variant="outline"
							>{m.orders_mail_copy()}</Button
						>{/snippet}<Field.FieldGroup>
						{#if shown.record.email}<CheckboxField
								field={fields.mailCustomer}
								label={shown.record.email}
							/>{/if}
						<TextField
							field={fields.recipients}
							label={m.orders_mail_extra()}
							description={m.orders_mail_access()}
						/>
					</Field.FieldGroup></FormDialog
				>
			{/if}
			{#if notes.length}
				<NotesList {notes} />
			{/if}
		</Card.Content>
	</Card.Root>
{/if}
