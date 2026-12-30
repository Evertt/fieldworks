<!--
	@component
	The customer's answer to an offer, signed. Afterwards they're on the offer's own page, with their
	signature: it no longer is among those that await an answer.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";

	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import SignaturePad from "#lib/components/form/signature-pad.svelte";
	import TextField from "#lib/components/form/text-field.svelte";
	import { formatCents } from "#lib/i18n/index.ts";

	import { totals, amounts } from "./model.ts";
	import { decideQuotation, type getMyQuotations } from "./quotations.remote.ts";
	let {
		offer: latest,
		accept,
	}: { offer: Awaited<ReturnType<typeof getMyQuotations>>[number]; accept: boolean } = $props();
	const shown = new ShownRecord(() => ({ offer: latest, signature: "" }));
	const offer = $derived(shown.record.offer);
	const action = $derived(accept ? m.quotations_accept() : m.quotations_decline());
	const answer = $derived(accept ? "accept" : "decline");
	const form = $derived(decideQuotation.for(shown.key));
	const fields = $derived(form.fields);
	let signature = $derived(shown.record.signature);
	const options = $derived(
		offer.lines.flatMap((line, index) => (line.optional ? [{ line, index }] : [])),
	);
	const own = $derived(
		resolve("/(mobile)/(customer)/(modules)/quotations/portal/[id]", { id: String(offer.id) }),
	);
	// Read the same checkboxes that will be submitted, including after a validation refusal.
	const chosen = $derived(
		options.flatMap(({ index }, i) => (fields.choices[i].include.value() ? [index] : [])),
	);
	const total = $derived(totals(offer.lines, offer.discount, chosen));
</script>

<FormDialog
	{form}
	bind:open={shown.open}
	title={action}
	submitLabel={action}
	description={offer.number + " · " + m.quotations_confirm()}
	hidden={{ id: String(offer.id), answer }}
	done={m.quotations_recorded()}
	leave={page.url.pathname === own ? undefined : own}
	destructive={!accept}
>
	{#snippet trigger(props)}<Button {...props} variant={accept ? "default" : "outline"}
			>{action}</Button
		>{/snippet}
	<Field.FieldGroup>
		{#if accept}
			{#if options.length}
				<p class="text-sm">{m.quotations_options()}</p>
				{#each options as option, i (option.index)}
					{const value = $derived(amounts(option.line, offer.discount))}
					<input {...fields.choices[i].index.as("hidden", String(option.index))} />
					<label class="flex items-center gap-2 text-sm"
						><input
							{...fields.choices[i].include.as("checkbox", false)}
							class="size-5 rounded border-input text-primary focus-visible:ring-ring"
						/>{option.line.description} · {formatCents(value.net + value.vat)}</label
					>
				{/each}
			{/if}
			<strong>{m.quotations_total()} · {formatCents(total.total)}</strong>
		{/if}
		<TextField field={fields.signer} label={m.quotations_signer()} />
		<SignaturePad bind:value={signature} invalid={!!fields.signature.issues()?.length} />
		<input {...fields.signature.as("hidden", signature)} />
		<Field.FieldError errors={fields.signature.issues()} />
	</Field.FieldGroup>
</FormDialog>
