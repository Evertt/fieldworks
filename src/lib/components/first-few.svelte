<!--
	@component
	The first few of a long list on a record's page, with a button to show the rest and to fold it
	again: `children` draws the `items` it's given. A list hardly longer than `limit` is shown whole,
	as the button would take the place of the one or two it hides.
-->
<script lang="ts" generics="T">
	import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
	import ChevronUpIcon from "@lucide/svelte/icons/chevron-up";
	import type { Snippet } from "svelte";

	import { formatNumber } from "#lib/i18n/index.ts";

	let {
		items,
		limit = 5,
		children,
	}: {
		items: readonly T[];
		limit?: number;
		children: Snippet<[readonly T[]]>;
	} = $props();

	/** How many over the limit are still shown. */
	const SLACK = 2;

	let all = $state(false);
	const long = $derived(items.length > limit + SLACK);
</script>

{@render children(long && !all ? items.slice(0, limit) : items)}
{#if long}
	<Button
		variant="ghost"
		size="sm"
		class="self-start print:hidden"
		aria-expanded={all}
		onclick={() => (all = !all)}
		data-show-all
	>
		{#if all}
			<ChevronUpIcon data-icon="inline-start" />
			{m.common_show_fewer()}
		{:else}
			<ChevronDownIcon data-icon="inline-start" />
			{m.common_show_all({ count: formatNumber(items.length) })}
		{/if}
	</Button>
{/if}
