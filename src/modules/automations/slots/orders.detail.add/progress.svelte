<!--
	@component
	Giving an order the first of the tenant's own statuses, in its page's "Add" row.
-->
<script lang="ts">
	import TagIcon from "@lucide/svelte/icons/tag";

	import AddFirst from "#lib/components/add-first.svelte";

	import { getOrderProgress, giveOrderStatus } from "../../progress/progress.remote.ts";
	import StatusDialog from "../../progress/status-dialog.svelte";

	let { number, id }: { number: string; id: number } = $props();

	const data = $derived(await getOrderProgress(number));
</script>

{#if data.choices.length}
	<AddFirst empty={!data.history.length} label={m.automations_give_first()} icon={TagIcon}>
		{#snippet children(dialog)}
			<StatusDialog
				bind:open={dialog.open}
				form={giveOrderStatus.for(String(id))}
				orderId={id}
				choices={data.choices}
			/>
		{/snippet}
	</AddFirst>
{/if}
