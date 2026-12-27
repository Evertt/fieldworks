<!-- The pad is the preview. Only submit the stroke the named signer explicitly confirmed. -->
<script lang="ts">
	import type { RemoteFormField } from "$app/server";
	import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
	import { watch } from "runed";

	import { withoutValue } from "#lib/components/form/line-items.svelte.ts";
	import SignaturePad from "#lib/components/form/signature-pad.svelte";

	let {
		field,
		name,
		label,
		ink = $bindable(""),
	}: { field: RemoteFormField<string>; name: string; label?: string; ink?: string } = $props();

	let confirmed = $state(false);
	watch.pre([() => name, () => ink], () => {
		confirmed = false;
	});
	const errors = $derived(confirmed ? undefined : field.issues());
</script>

<SignaturePad bind:value={ink} {label} invalid={!!errors?.length} />
<input {...withoutValue(field.as("hidden", ""))} value={confirmed ? ink : ""} />
{#if ink}
	{#if confirmed}
		<p class="flex items-center gap-2 text-sm font-medium wrap-anywhere" role="status">
			<CircleCheckIcon class="size-5 shrink-0" />
			{m.portal_signature_confirmed({ name })}
		</p>
	{:else if name}
		<Button
			type="button"
			variant="outline"
			class="h-auto min-h-12 whitespace-normal"
			onclick={() => (confirmed = true)}
			data-confirm-signature
		>
			<span class="wrap-anywhere">{m.portal_sign_as({ name })}</span>
		</Button>
	{:else}
		<p class="text-sm text-destructive">{m.portal_signer_required()}</p>
	{/if}
{/if}
<Field.FieldError {errors} />
