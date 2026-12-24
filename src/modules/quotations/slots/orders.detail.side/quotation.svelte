<script lang="ts">
	import { getQuotationForOrder } from "../../quotations.remote.ts";
	import Sheet from "../../sheet.svelte";
	let { id }: { id: number } = $props();
	const offer = $derived(await getQuotationForOrder(id));
</script>

{#if offer}<Sheet {offer} />{/if}
