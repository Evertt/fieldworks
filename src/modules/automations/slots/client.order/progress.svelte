<!--
	@component
	The own statuses meant for customers, on an order's page in the customer portal (`client.order`).
	Nothing for an order without them.
-->
<script lang="ts">
	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";

	import History from "../../progress/history.svelte";
	import { getClientProgress } from "../../progress/progress.remote.ts";

	let { number }: { number: string } = $props();

	const history = $derived(await getClientProgress(number));
	refreshOnActivity(() => getClientProgress(number).refresh(), { types: ["order"] });
</script>

{#if history.length}
	<Card.Root class="rounded-xl">
		<Card.Header>
			<Card.Title>{m.automations_progress()}</Card.Title>
		</Card.Header>
		<Card.Content><History {history} /></Card.Content>
	</Card.Root>
{/if}
