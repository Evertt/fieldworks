<!--
	@component
	Completes a job with the work order's sign-off: the engineer's signature, under their name as the
	office knows them (shown, not sent), then the name of who signs for the customer and their
	signature. Where the customer can't sign, the engineer ticks that and says why, in place of both. The
	engineer always signs. A refusal of the order as a whole (e.g. a checklist that
	isn't completed) shows until the modules' cards change what the order may do (`partsChanged`).
-->
<script lang="ts">
	import { beforeNavigate } from "$app/navigation";
	import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
	import { watch } from "runed";
	import { toast } from "svelte-sonner";

	import CheckboxField from "#lib/components/form/checkbox-field.svelte";
	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import FormField from "#lib/components/form/form-field.svelte";
	import SubmitButton from "#lib/components/form/submit-button.svelte";
	import { ran, submitted } from "#lib/components/form/submitted.ts";
	import TextField from "#lib/components/form/text-field.svelte";
	import type { ConnectionFailure } from "#lib/errors/classify.ts";
	import { connectionMessage } from "#lib/errors/messages.ts";
	import { WorkSignature } from "#lib/orders/components.ts";

	import { checkCompletion, completeWork } from "../portal.remote.ts";

	let {
		customerId,
		email,
		orderId,
		contactName,
		engineerName,
		partsChanged,
		work,
		active,
		ondone,
	}: {
		customerId: number;
		email: string;
		orderId: number;
		contactName: string;
		engineerName: string;
		partsChanged: number;
		work: string;
		active: boolean;
		/** Called once the job is completed. */
		ondone?: () => void;
	} = $props();

	let signature = $state("");
	let engineerSignature = $state("");
	let pads = $state(0);
	let leaving = $state(false);
	let destination = $state("");
	let disconnected = $state.raw<ConnectionFailure>();
	const definitelyUnsent = () => disconnected?.outcome === "unsent";
	let checking = $state(false);
	async function checkSaved() {
		if (checking) return;
		checking = true;
		await ran(async () => {
			const status = await checkCompletion(String(orderId));
			if (status === "in_progress") disconnected = undefined;
		});
		checking = false;
	}

	function clearMarks() {
		signature = "";
		engineerSignature = "";
		pads++;
	}

	// Keep recipients and typed names intact while discarding both the images and confirmations.
	watch.pre(
		[() => work, () => partsChanged, () => active, () => engineerName],
		() => {
			if (signature || engineerSignature) {
				clearMarks();
				if (active && !form.pending) toast.warning(m.portal_work_changed());
			}
		},
		{ lazy: true },
	);

	beforeNavigate(({ from, to, cancel, willUnload, shallow, type }) => {
		if (shallow || !active || !(signature || engineerSignature) || form.pending) return;
		if (from?.url.pathname === to?.url.pathname && from?.url.search === to?.url.search) return;
		cancel();
		if (willUnload || !to) return;
		const ask = () => {
			destination = to.url.href;
			leaving = true;
		};
		// Back has already moved the browser. Wait for Kit to restore this entry before
		// opening the dialog's own shallow entry or it too will be popped straight away.
		if (type === "popstate") window.addEventListener("popstate", ask, { once: true });
		else ask();
	});
	/** The customer can't sign: the engineer says why instead. */
	let unsigned = $state(false);
	/** Hides what the customer signed with, and lets go of it: the pad comes back empty. */
	function setUnsigned(checked: boolean) {
		unsigned = checked;
		signature = "";
	}
	// Of this order and customer: a form keeps what was typed, also when it's drawn again.
	const form = $derived(completeWork.for(`${orderId}/${customerId}`));
	const fields = $derived(form.fields);
	const signer = $derived((fields.signerName.value() ?? contactName).trim());

	/** The customer's address, once ticked: another one that comes in its place isn't. */
	let mailTo = $state<string>();

	// `partsChanged` as it was when the form was last sent: once it's changed, the refusal is outdated.
	let sentAt = $state(0);
	const refusal = $derived(sentAt === partsChanged ? fields.issues() : undefined);
</script>

<form
	{...form.enhance(async (instance) => {
		if (disconnected?.outcome === "unknown" || checking) return;
		sentAt = partsChanged;
		disconnected = undefined;
		const accepted = await submitted(instance.submit, (error) => (disconnected = error));
		if (!accepted) {
			// A connection failure before sending is not a refusal. Keep the captured input
			// until the work changes or the engineer leaves the screen.
			if (!definitelyUnsent()) clearMarks();
			return;
		}
		clearMarks();
		if (instance.result === false) toast.warning(m.portal_job_completed_no_mail());
		else toast.success(m.portal_job_completed());
		ondone?.();
	})}
	class="flex flex-col gap-6"
>
	<input {...fields.id.as("hidden", String(orderId))} />
	<fieldset class="flex flex-col gap-4" data-signature="engineer">
		<legend class="mb-2 text-sm font-semibold">{m.portal_engineer_signature()}</legend>
		<!-- Not submitted: the server signs in the engineer's own name. -->
		<FormField
			label={m.portal_engineer_name()}
			issues={undefined}
			description={m.portal_engineer_name_description()}
		>
			{#snippet children({ id })}
				<Input {id} value={engineerName} readonly />
			{/snippet}
		</FormField>
		{#if active}
			{#key pads}
				<WorkSignature
					bind:ink={engineerSignature}
					field={fields.engineerSignature}
					name={engineerName}
					label={m.portal_engineer_signature_pad()}
				/>
			{/key}
		{/if}
	</fieldset>
	<fieldset class="flex flex-col gap-4" data-signature="customer">
		<legend class="mb-2 text-sm font-semibold">{m.portal_customer_signature()}</legend>
		<CheckboxField
			field={fields.unsigned}
			label={m.portal_unsigned()}
			checked={unsigned}
			onvalue={setUnsigned}
		/>
		{#if unsigned}
			<TextField
				field={fields.unsignedReason}
				label={m.portal_unsigned_reason()}
				description={m.portal_unsigned_reason_description()}
			/>
		{:else}
			<TextField
				field={fields.signerName}
				label={m.portal_signed_by()}
				value={contactName}
				autocomplete="off"
				description={m.portal_signed_by_description()}
			/>
			{#if active}
				{#key pads}
					<WorkSignature bind:ink={signature} field={fields.signature} name={signer} />
				{/key}
			{/if}
		{/if}
	</fieldset>
	<Field.FieldError errors={refusal} />
	<fieldset class="flex flex-col gap-3">
		<legend class="mb-2 font-semibold">{m.orders_mail_copy()}</legend><Field.FieldGroup>
			{#if email}
				<CheckboxField
					field={fields.mailCustomer}
					label={email}
					checked={mailTo === email}
					onvalue={(checked) => (mailTo = checked ? email : undefined)}
				/>
				<input {...fields.address.as("hidden", email)} />
			{/if}
			<input {...fields.customerId.as("hidden", String(customerId))} />
			<TextField
				field={fields.recipients}
				label={m.orders_mail_extra()}
				description={m.orders_mail_access()}
			/>
		</Field.FieldGroup>
	</fieldset>
	{#if disconnected}
		<p class="text-sm text-destructive" role="alert">
			{connectionMessage(disconnected)}
		</p>
	{/if}
	{#if disconnected?.outcome === "unknown"}
		<Button
			type="button"
			class="h-auto min-h-12 whitespace-normal"
			disabled={checking}
			onclick={checkSaved}
		>
			{m.common_check_saved()}
		</Button>
	{:else}
		<SubmitButton size="lg" class="h-12 text-base" icon={CircleCheckIcon} pending={form.pending}>
			{m.portal_complete_job()}
		</SubmitButton>
	{/if}
</form>

<ConfirmDialog
	bind:open={leaving}
	title={m.portal_discard_signatures_title()}
	description={m.portal_discard_signatures_detail()}
	confirmLabel={m.portal_discard_signatures()}
	destructive
	onconfirm={async () => clearMarks()}
	leave={destination}
/>
