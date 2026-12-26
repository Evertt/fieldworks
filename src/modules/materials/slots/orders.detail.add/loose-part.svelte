<!--
	@component
	Adding an order's first part that isn't in the catalogue, in its page's "Add" row.
-->
<script lang="ts">
	import PackagePlusIcon from "@lucide/svelte/icons/package-plus";

	import AddFirst from "#lib/components/add-first.svelte";

	import LoosePartDialog from "../../loose/loose-part-dialog.svelte";
	import { getLooseParts, saveOfficePart } from "../../loose/loose-parts.remote.ts";

	let { number, id }: { number: string; id: number } = $props();

	const data = $derived(await getLooseParts(number));
</script>

{#if data.canChange}
	<AddFirst empty={!data.parts.length} label={m.materials_loose_add_first()} icon={PackagePlusIcon}>
		{#snippet children(dialog)}
			<LoosePartDialog orderId={id} save={saveOfficePart} priced bind:open={dialog.open} />
		{/snippet}
	</AddFirst>
{/if}
