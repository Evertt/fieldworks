<!--
	@component
	Asks before mailing an offer to its customer's address, the first time or again. It sends the
	version and the address it showed, and the server refuses if either changed since.
-->
<script lang="ts">
	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";

	import { type getQuotation, sendQuotation } from "./quotations.remote.ts";

	let {
		offer,
	}: {
		offer: Pick<
			Awaited<ReturnType<typeof getQuotation>>["items"][number],
			"id" | "logVersion" | "state" | "email"
		>;
	} = $props();

	const shown = new ShownRecord(() => ({
		version: offer.logVersion,
		address: offer.email ?? "",
	}));
	const label = $derived(offer.state === "sent" ? m.quotations_resend() : m.quotations_send());
</script>

<ConfirmDialog
	bind:open={shown.open}
	form={sendQuotation.for(String(offer.id))}
	hidden={{
		id: String(offer.id),
		version: String(shown.record.version),
		address: shown.record.address,
	}}
	title={label}
	description={m.quotations_send_to({ address: shown.record.address })}
	confirmLabel={label}
	done={(ok) => (ok ? m.quotations_mailed() : m.quotations_check_mail())}
>
	{#snippet trigger(props)}<Button {...props}>{label}</Button>{/snippet}
</ConfirmDialog>
