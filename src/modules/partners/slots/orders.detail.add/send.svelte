<!--
	@component
	Sending an order to a partner, in its page's "Add" row while it was never sent.
-->
<script lang="ts">
	import HandshakeIcon from "@lucide/svelte/icons/handshake";

	import AddFirst from "#lib/components/add-first.svelte";

	import { getShares } from "../../partners.remote.ts";
	import SendDialog from "../../send-dialog.svelte";

	let { id, number }: { id: number; number: string } = $props();
	const data = $derived(await getShares(number));
</script>

{#if data.partners.length}
	<AddFirst empty={!data.shares.length} label={m.partnerships_send()} icon={HandshakeIcon}>
		{#snippet children(dialog)}
			<SendDialog bind:open={dialog.open} {id} partners={data.partners} />
		{/snippet}
	</AddFirst>
{/if}
