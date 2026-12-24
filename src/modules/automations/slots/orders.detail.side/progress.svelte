<!--
	@component
	The order's own statuses on its page in the office (`orders.detail.side`): how it stands, how it
	got there, and a button to give it another. Nothing for a tenant without statuses.
-->
<script lang="ts">
	import { refreshOnRecordChange } from "#lib/components/activity/change-feed.svelte.ts";

	import History from "../../progress/history.svelte";
	import { getOrderProgress, giveOrderStatus } from "../../progress/progress.remote.ts";
	import StatusDialog from "../../progress/status-dialog.svelte";

	let { number, id }: { number: string; id: number } = $props();

	const data = $derived(await getOrderProgress(number));
	refreshOnRecordChange(
		() => ({ type: "order", id }),
		() => getOrderProgress(number).refresh(),
	);
</script>

{#if data.history.length || data.choices.length}
	<Card.Root>
		<Card.Header>
			<Card.Title>{m.automations_progress()}</Card.Title>
		</Card.Header>
		<Card.Content class="flex flex-col gap-4">
			{#if data.history.length}
				<History history={data.history} />
			{:else}
				<p class="text-sm text-muted-foreground">{m.automations_no_progress()}</p>
			{/if}
			{#if data.choices.length}
				<StatusDialog form={giveOrderStatus.for(String(id))} orderId={id} choices={data.choices} />
			{/if}
		</Card.Content>
	</Card.Root>
{/if}
