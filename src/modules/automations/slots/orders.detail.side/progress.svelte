<!--
	@component
	The order's own statuses on its page in the office (`orders.detail.side`): how it stands, how it
	got there, and a button to give it another. Nothing until it got one: the page's
	"Add" row gives the first (`orders.detail.add`).
-->
<script lang="ts">
	import TagIcon from "@lucide/svelte/icons/tag";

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

{#if data.history.length}
	<Card.Root>
		<Card.Header>
			<Card.Title>{m.automations_progress()}</Card.Title>
		</Card.Header>
		<Card.Content class="flex flex-col gap-4">
			<History history={data.history} />
			{#if data.choices.length}
				<StatusDialog form={giveOrderStatus.for(String(id))} orderId={id} choices={data.choices}>
					{#snippet trigger(props)}
						<Button {...props} variant="outline" size="sm" class="self-start">
							<TagIcon data-icon="inline-start" />
							{m.automations_give()}
						</Button>
					{/snippet}
				</StatusDialog>
			{/if}
		</Card.Content>
	</Card.Root>
{/if}
