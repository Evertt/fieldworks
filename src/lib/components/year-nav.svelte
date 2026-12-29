<!--
	@component
	The year a page shows, with a step to the one before and after. The year is in the URL with
	`href`, which gives a year's link (read it back with `askedYear()`), or else the page's own state
	(`bind:year`).
-->
<script lang="ts">
	import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
	import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";

	import { yearBounds } from "#lib/schema.ts";

	let {
		year = $bindable(),
		max = yearBounds.max,
		href,
	}: {
		year: number;
		/** The last year to go to, e.g. this one for a page of what happened. */
		max?: number;
		href?: (year: number) => string;
	} = $props();
</script>

{#snippet step(to: number, label: string, Icon: typeof ChevronLeftIcon)}
	{const known = $derived(to >= yearBounds.min && to <= max)}
	<Button
		href={known ? href?.(to) : undefined}
		onclick={href ? undefined : () => (year = to)}
		disabled={!known}
		variant="outline"
		size="icon"
		aria-label={label}
		data-sveltekit-replacestate
	>
		<Icon />
	</Button>
{/snippet}

<div class="flex items-center gap-2">
	{@render step(year - 1, m.common_year_before(), ChevronLeftIcon)}
	<span class="px-2 text-lg font-semibold tabular-nums" data-year>{year}</span>
	{@render step(year + 1, m.common_year_after(), ChevronRightIcon)}
</div>
