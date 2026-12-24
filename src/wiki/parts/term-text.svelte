<!--
	@component
	A message's text with terms in it (`[[gate|the gate]]`, `../term-parts.ts`), each opening its
	explanation. `raised` keeps them clickable in a box that is a button as a whole (`<Term cover>`).
-->
<script lang="ts">
	import { termParts } from "../term-parts.ts";
	import Term from "./term.svelte";

	let { text, raised = false }: { text: string; raised?: boolean } = $props();
</script>

{#each termParts(text) as part, index (index)}{#if part.term}<Term
			id={part.term}
			class={raised ? "relative z-10" : undefined}>{part.text}</Term
		>{:else}{part.text}{/if}{/each}
