<!--
	@component
	Completes a job with the work order's sign-off: the engineer's signature, under their name as the
	office knows them, then the name of who signs for the customer and their
	signature. Where the customer can't sign, the engineer ticks that and says why, in place of both. The
	engineer always signs. A refusal of the order as a whole (e.g. a checklist that
	isn't completed) shows until the modules' cards change what the order may do (`partsChanged`).
-->
<script lang="ts">
	import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
	import { watch } from "runed";
	import { untrack } from "svelte";
	import { toast } from "svelte-sonner";

	import CheckboxField from "#lib/components/form/checkbox-field.svelte";
	import FormField from "#lib/components/form/form-field.svelte";
	import SignaturePad from "#lib/components/form/signature-pad.svelte";
	import SubmitButton from "#lib/components/form/submit-button.svelte";
	import { ran, submitted } from "#lib/components/form/submitted.ts";
	import TextField from "#lib/components/form/text-field.svelte";
	import type { ConnectionFailure } from "#lib/errors/classify.ts";
	import { connectionMessage } from "#lib/errors/messages.ts";

	import { checkCompletion, completeWork } from "../engineer.remote.ts";

	let {
		reviewedPhotos,
		reviewedWork,
		customerId,
		email,
		orderId,
		contactName,
		engineerName,
		partsChanged,
		saving,
		ondone,
	}: {
		reviewedPhotos?: string;
		reviewedWork: number;
		customerId: number;
		email: string;
		orderId: number;
		contactName: string;
		engineerName: string;
		partsChanged: number;
		saving: boolean;
		/** Called once the job is completed. */
		ondone?: () => void;
	} = $props();

	let signature = $state("");
	let engineerSignature = $state("");
	let disconnected = $state.raw<ConnectionFailure>();
	let checking = $state(false);
	let pads = $state(0);

	/** Invalidate both drawings only when the saved work changes. */
	export function invalidate(reason: string) {
		if (!signature && !engineerSignature) return;
		signature = engineerSignature = "";
		pads++;
		if (!form.pending) toast.warning(reason);
	}

	const engineer = $derived(engineerName.trim());
	watch.pre(
		() => engineer,
		() => {
			if (engineerSignature && !form.pending) toast.warning(m.portal_engineer_name_changed());
			engineerSignature = "";
		},
		{ lazy: true },
	);

	const uncertain = () => disconnected?.outcome === "unknown";
	async function reconcile() {
		checking = true;
		await ran(async () => {
			const status = await checkCompletion(String(orderId));
			if (status === "in_progress") disconnected = undefined;
		});
		checking = false;
	}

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
	// An office edit to the contact must never rename the person who just signed.
	const suggestedName = untrack(() => contactName);
	const signer = $derived((fields.signerName.value() ?? suggestedName).trim());
	watch.pre(
		() => signer,
		() => {
			if (signature && !form.pending) toast.warning(m.portal_signer_changed());
			signature = "";
		},
		{ lazy: true },
	);

	/** The customer's address, once ticked: another one that comes in its place isn't. */
	let mailTo = $state<string>();

	// `partsChanged` as it was when the form was last sent: once it's changed, the refusal is outdated.
	let sentAt = $state(0);
	const refusal = $derived(sentAt === partsChanged ? fields.issues() : undefined);
</script>

<form
	{...form.enhance(async (instance) => {
		// Kit has already counted this submission before invoking enhance.
		if (saving || checking || form.pending > 1) return;
		if (uncertain()) {
			await reconcile();
			return;
		}
		sentAt = partsChanged;
		disconnected = undefined;
		if (!(await submitted(instance.submit, (error) => (disconnected = error)))) {
			if (
				uncertain() ||
				fields.reviewedWork.issues()?.length ||
				fields.reviewedPhotos.issues()?.length
			)
				await reconcile();
			return;
		}
		if (instance.result === false) toast.warning(m.portal_job_completed_no_mail());
		else toast.success(m.portal_job_completed());
		ondone?.();
	})}
	class="flex flex-col gap-6"
>
	<input {...fields.id.as("hidden", String(orderId))} />
	{#if reviewedPhotos !== undefined}<input
			{...fields.reviewedPhotos.as("hidden", reviewedPhotos)}
		/>{/if}
	{#if reviewedWork !== undefined}
		<input {...fields.reviewedWork.as("hidden", String(reviewedWork))} />
	{/if}
	<!-- Compare only. The name stored with the signature comes from the server. -->
	<input {...fields.seenEngineer.as("hidden", engineer)} />
	<fieldset class="flex flex-col gap-4" data-signature="engineer">
		<legend class="mb-2 text-sm font-semibold">{m.portal_engineer_signature()}</legend>
		<FormField
			label={m.portal_engineer_name()}
			issues={undefined}
			description={m.portal_engineer_name_description()}
		>
			{#snippet children({ id })}
				<Input {id} value={engineerName} readonly />
			{/snippet}
		</FormField>
		{#key [pads, engineer].join("/")}<SignaturePad
				bind:value={engineerSignature}
				label={m.portal_engineer_signature_pad()}
				invalid={!!fields.engineerSignature.issues()?.length}
			/>
		{/key}<input {...fields.engineerSignature.as("hidden", engineerSignature)} />
		<Field.FieldError errors={fields.engineerSignature.issues()} />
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
				value={suggestedName}
				autocomplete="off"
				description={m.portal_signed_by_description()}
			/>
			{#key [pads, signer].join("/")}<SignaturePad
					bind:value={signature}
					invalid={!!fields.signature.issues()?.length}
				/>
			{/key}<input {...fields.signature.as("hidden", signature)} />
			<Field.FieldError errors={fields.signature.issues()} />
		{/if}
	</fieldset>
	<Field.FieldError errors={refusal} />
	<Field.FieldError errors={fields.reviewedWork.issues()} /><Field.FieldError
		errors={fields.reviewedPhotos.issues()}
	/>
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
		<p class="text-sm text-destructive" role="alert">{connectionMessage(disconnected)}</p>
	{/if}
	<SubmitButton
		disabled={saving || checking}
		size="lg"
		class="h-12 text-base"
		icon={CircleCheckIcon}
		pending={form.pending}
	>
		{disconnected?.outcome === "unknown" ? m.common_try_again() : m.portal_complete_job()}
	</SubmitButton>
</form>
