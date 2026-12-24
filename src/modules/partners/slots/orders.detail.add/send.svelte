<!--
	@component
	Sending an order to a partner, in its page's "Add" row while it was never sent.
-->
<script lang="ts">
	import { getShares } from "../../partners.remote.ts";
	import SendDialog from "../../send-dialog.svelte";

	let { id, number }: { id: number; number: string } = $props();
	const data = $derived(await getShares(number));
</script>

{#if data.partners.length}
	<SendDialog {id} partners={data.partners} offered={!data.shares.length} />
{/if}
