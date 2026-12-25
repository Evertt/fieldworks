<!--
	@component
	The own statuses on an engineer's page of one of their orders (`portal.order`): how it stands, and
	a button to give one meant for engineers ("Customer not at home"). Nothing without either.
-->
<script lang="ts">
	import TagIcon from "@lucide/svelte/icons/tag";

	import { refreshOnRecordChange } from "#lib/components/activity/change-feed.svelte.ts";

	import History from "../../progress/history.svelte";
	import { getFieldProgress, giveFieldStatus } from "../../progress/progress.remote.ts";
	import StatusDialog from "../../progress/status-dialog.svelte";

	let { number, id }: { number: string; id: number; changed: () => void } = $props();

	const data = $derived(await getFieldProgress(number));
	refreshOnRecordChange(
		() => ({ type: "order", id }),
		() => getFieldProgress(number).refresh(),
	);
</script>

{#if data.history.length || data.choices.length}
	<Card.Root>
		<Card.Header>
			<Card.Title>{m.automations_progress()}</Card.Title>
			<Card.Description>{m.automations_field_description()}</Card.Description>
		</Card.Header>
		<Card.Content class="flex flex-col gap-4">
			{#if data.history.length}<History history={data.history} />{/if}
			{#if data.choices.length}
				<StatusDialog form={giveFieldStatus.for(String(id))} orderId={id} choices={data.choices}>
					{#snippet trigger(props)}
						<Button {...props} variant="outline" size="lg" class="h-12 w-full">
							<TagIcon data-icon="inline-start" />
							{m.automations_give()}
						</Button>
					{/snippet}
				</StatusDialog>
			{/if}
		</Card.Content>
	</Card.Root>
{/if}
