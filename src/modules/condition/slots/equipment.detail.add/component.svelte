<!--
	@component
	A unit's first component, in its page's "Add" row.
-->
<script lang="ts">
	import ComponentIcon from "@lucide/svelte/icons/component";

	import { refreshOnRecordChange } from "#lib/components/activity/change-feed.svelte.ts";

	import { getUnitComponents } from "../../components.remote.ts";
	import ComponentDialog from "../../detail/component-dialog.svelte";

	let { serialNumber }: { serialNumber: string } = $props();

	const data = $derived(await getUnitComponents(serialNumber));
	const unitId = $derived(data.unit.id);
	// The first one added elsewhere: then the card is there, and this isn't.
	refreshOnRecordChange(
		() => !data.components.length && { type: "equipment", id: unitId },
		() => getUnitComponents(serialNumber).refresh(),
	);
	let adding = $state(false);
</script>

{#if !data.components.length}
	<Button variant="outline" size="sm" onclick={() => (adding = true)}>
		<ComponentIcon data-icon="inline-start" />
		{m.condition_component_add_first()}
	</Button>
{/if}
<!-- The dialog stays when the button goes, to close as any other once the first is saved. -->
<ComponentDialog
	bind:open={adding}
	unit={data.unit}
	editing={null}
	checkpoints={data.checkpoints}
	hasArticles={data.has.materials}
	hasCheckpoints={data.has.checklists}
/>
