<!--
	@component
	A word or a box's name that opens its explanation (`../terms.ts`) in a card beside it, dotted
	underlined. Without children it shows the term's own name. `cover` makes the whole of the nearest
	positioned box the button, for a box in a diagram; other terms in that box then need
	`relative z-10` (`<TermText raised>`).
-->
<script lang="ts">
	import type { Snippet } from "svelte";

	import { cn } from "#lib/utils.ts";

	import { type TermId, terms } from "../terms.ts";
	import Explanation from "./explanation.svelte";

	let {
		id,
		cover = false,
		class: className,
		children,
	}: {
		id: TermId;
		cover?: boolean;
		class?: string;
		children?: Snippet;
	} = $props();
</script>

<Popover.Root
	><Popover.Trigger
		data-term={id}
		class={cn(
			"cursor-pointer rounded-xs [text-align:inherit] underline decoration-dotted decoration-[1.5px] underline-offset-3 outline-none hover:decoration-solid focus-visible:ring-2 focus-visible:ring-ring",
			cover && "after:absolute after:inset-0 after:rounded-[inherit]",
			className,
		)}
		>{#if children}{@render children()}{:else}{terms[id].title()}{/if}</Popover.Trigger
	><Popover.Content class="max-h-[min(30rem,70vh)] w-[min(24rem,calc(100vw-2rem))] overflow-y-auto">
		<Explanation {id} />
	</Popover.Content></Popover.Root
>
