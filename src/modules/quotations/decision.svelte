<!--
	@component
	The customer's answer to an offer, signed. Afterwards they're on the offer's own page, with their
	signature: it no longer is among those that await an answer.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";

	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import SignaturePad from "#lib/components/form/signature-pad.svelte";
	import TextField from "#lib/components/form/text-field.svelte";
	import { formatCents } from "#lib/i18n/index.ts";

	import { totals, amounts } from "./model.ts";
	import { decideQuotation, type getMyQuotations } from "./quotations.remote.ts";
	let {
		offer,
		accept,
	}: { offer: Awaited<ReturnType<typeof getMyQuotations>>[number]; accept: boolean } = $props();
	const action = $derived(accept ? m.quotations_accept() : m.quotations_decline());
	const answer = $derived(accept ? "accept" : "decline");
	const form = $derived(decideQuotation.for(answer + offer.id));
	const fields = $derived(form.fields);
	let signature = $state("");
	let chosen = $state<number[]>([]);
	let open = $state(false);
	const options = $derived(
		offer.lines.flatMap((line, index) => (line.optional ? [{ line, index }] : [])),
	);
	const own = $derived(
		resolve("/(customer)/(modules)/quotations/portal/[id]", { id: String(offer.id) }),
	);
	const total = $derived(totals(offer.lines, offer.discount, chosen));
</script>

<Button
	variant={accept ? "default" : "outline"}
	onclick={() => {
		signature = "";
		chosen = [];
		open = true;
	}}>{action}</Button
>
<FormDialog
	class="max-h-[90dvh] overflow-y-auto"
	{form}
	bind:open
	title={action}
	submitLabel={action}
	description={offer.number + " · " + m.quotations_confirm()}
	hidden={{ id: String(offer.id), answer }}
	done={m.quotations_recorded()}
	leave={page.url.pathname === own ? undefined : own}
	destructive={!accept}
>
	<Field.FieldGroup>
		{#if accept}
			{#if options.length}
				<p class="text-sm">{m.quotations_options()}</p>
				{#each options as option, i (option.index)}
					{@const value = amounts(option.line, offer.discount)}
					<input {...fields.choices[i].index.as("hidden", String(option.index))} />
					<label class="flex items-center gap-2 text-sm"
						><input
							{...fields.choices[i].include.as("checkbox", false)}
							class="size-5 rounded border-input text-primary focus-visible:ring-ring"
							onchange={(e) =>
								(chosen = e.currentTarget.checked
									? [...chosen, option.index]
									: chosen.filter((x) => x !== option.index))}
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
