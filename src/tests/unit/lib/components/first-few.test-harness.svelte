<!--
	@component
	A list in a `<FirstFew>`, for `first-few.svelte.spec.ts`.
-->
<script lang="ts">
	import FirstFew from "#lib/components/first-few.svelte";

	let { count, limit }: { count: number; limit?: number } = $props();

	const items = $derived(Array.from({ length: count }, (_, i) => `Door ${i + 1}`));
</script>

<FirstFew {items} {limit} label="Doors">
	{#snippet children(shown)}
		<ul>
			{#each shown as item (item)}<li>{item}</li>{/each}
		</ul>
	{/snippet}
</FirstFew>
