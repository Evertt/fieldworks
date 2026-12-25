<!--
	@component
	The tenant's own status of an order in the orders list.
-->
<script lang="ts">
	import type { OwnStatus } from "../columns/orders.list.columns.ts";

	let { value }: { value: OwnStatus } = $props();
</script>

{#if value}
	<Badge variant={value.tone}>{value.name}</Badge>
{/if}
