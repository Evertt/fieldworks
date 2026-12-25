<!--
	@component
	The service history of the units ("Activiteitenlog"): of all of them, or of a customer's (by
	code), newest first, as the activity log has it (`../server/history.ts`): the orders and
	checklists completed and the conditions recorded, with what they found and the advice.
-->
<script lang="ts">
	import ActivityList from "#lib/components/activity/activity-list.svelte";
	import FirstFew from "#lib/components/first-few.svelte";

	import { getServiceHistory } from "../feed.remote.ts";

	let {
		customer,
		limit = 12,
		shown = limit,
	}: {
		/** The customer's code; every customer's units without one. */
		customer: string | null;
		limit?: number;
		/** How many it shows before "Show all": every one, unless it's one of many cards on a page. */
		shown?: number;
	} = $props();

	const data = $derived(await getServiceHistory({ customer, limit }));
</script>

<Card.Root data-service-history>
	<Card.Header>
		<Card.Title>{m.condition_feed_title()}</Card.Title>
		<Card.Description>
			{data.customer
				? m.condition_feed_description_customer({ name: data.customer })
				: m.condition_feed_description()}
		</Card.Description>
	</Card.Header>
	<Card.Content class="flex flex-col gap-4">
		<FirstFew items={data.entries} label={m.condition_feed_title()} limit={shown}>
			{#snippet children(entries)}
				<ActivityList {entries} label={m.condition_feed_list()} empty={m.condition_feed_empty()} />
			{/snippet}
		</FirstFew>
	</Card.Content>
</Card.Root>
