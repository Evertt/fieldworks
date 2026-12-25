<!--
	@component
	The parts used on an order that aren't in the catalogue, on its page in the office
	(`orders.detail.side`), where they get their price. Nothing until it has one: the page's "Add" row
	adds the first (`orders.detail.add`).
-->
<script lang="ts">
	import { refreshOnRecordChange } from "#lib/components/activity/change-feed.svelte.ts";

	import {
		deleteOfficePart,
		getLooseParts,
		saveOfficePart,
	} from "../../loose/loose-parts.remote.ts";
	import LooseParts from "../../loose/loose-parts.svelte";

	let { number, id }: { number: string; id: number } = $props();

	const data = $derived(await getLooseParts(number));
	refreshOnRecordChange(
		() => ({ type: "order", id }),
		() => getLooseParts(number).refresh(),
	);
</script>

{#if data.parts.length}
	<Card.Root>
		<Card.Header>
			<Card.Title>{m.materials_loose_title()}</Card.Title>
			<Card.Description>{m.materials_loose_description()}</Card.Description>
		</Card.Header>
		<Card.Content>
			<LooseParts
				orderId={id}
				parts={data.parts}
				canChange={data.canChange}
				save={saveOfficePart}
				remove={deleteOfficePart}
				priced
			/>
		</Card.Content>
	</Card.Root>
{/if}
