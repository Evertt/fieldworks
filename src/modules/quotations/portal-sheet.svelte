<!--
	@component
	An offer in the customer portal: the document, with what the customer can still answer.
-->
<script lang="ts">
	import Decision from "./decision.svelte";
	import type { getMyQuotation } from "./quotations.remote.ts";
	import Sheet from "./sheet.svelte";

	let { offer }: { offer: Awaited<ReturnType<typeof getMyQuotation>> } = $props();
</script>

<Sheet {offer}>
	{#if offer.state === "sent" && !offer.expired}
		<Decision {offer} accept />
		<Decision {offer} accept={false} />
	{/if}
</Sheet>
