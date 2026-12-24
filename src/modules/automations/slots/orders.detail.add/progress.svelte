<!--
	@component
	Giving an order the first of the tenant's own statuses, in its page's "Add" row.
-->
<script lang="ts">
	import { getOrderProgress, giveOrderStatus } from "../../progress/progress.remote.ts";
	import StatusDialog from "../../progress/status-dialog.svelte";

	let { number, id }: { number: string; id: number } = $props();

	const data = $derived(await getOrderProgress(number));
</script>

{#if data.choices.length}
	<StatusDialog
		form={giveOrderStatus.for(String(id))}
		orderId={id}
		choices={data.choices}
		label={m.automations_give_first()}
		offered={!data.history.length}
	/>
{/if}
