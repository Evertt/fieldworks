<!--
	@component
	A unit's first component, in its page's "Add" row.
-->
<script lang="ts">
	import ComponentIcon from "@lucide/svelte/icons/component";

	import AddFirst from "#lib/components/add-first.svelte";

	import { getUnitComponents } from "../../components.remote.ts";
	import ComponentDialog from "../../detail/component-dialog.svelte";

	let { serialNumber }: { serialNumber: string } = $props();

	const data = $derived(await getUnitComponents(serialNumber));
</script>

<AddFirst
	empty={!data.components.length}
	label={m.condition_component_add_first()}
	icon={ComponentIcon}
>
	{#snippet children(dialog)}
		<ComponentDialog
			bind:open={dialog.open}
			unit={data.unit}
			editing={null}
			checkpoints={data.checkpoints}
			hasArticles={data.has.materials}
			hasCheckpoints={data.has.checklists}
		/>
	{/snippet}
</AddFirst>
