<!--
	@component
	A box in a diagram made of boxes (`<SystemMap>`, `<ServerLayers>`): a term's name, or its `title`,
	and a line or two below it. The whole box opens the explanation of `term`.
-->
<script lang="ts">
	import { cn } from "#lib/utils.ts";

	import type { TermId } from "../terms.ts";
	import TermText from "./term-text.svelte";
	import Term from "./term.svelte";

	let {
		term,
		title,
		text,
		class: className,
	}: {
		term?: TermId;
		/** Its name, where that isn't the term's own. */
		title?: string;
		/** What it does; it may hold terms (`[[gate|the gate]]`). */
		text: string;
		class?: string;
	} = $props();
</script>

<div class={cn("relative rounded-lg border bg-background p-2.5 text-sm leading-snug", className)}>
	<p class="font-semibold">
		{#if term && title}<Term id={term} cover>{title}</Term>{:else if term}<Term
				id={term}
				cover
			/>{:else}{title}{/if}
	</p>
	<p class="mt-0.5 text-xs opacity-80"><TermText {text} raised /></p>
</div>
