<!--
	@component
	The first few of a long list on a record's page, with a button to show the rest and to fold it
	again: `children` draws the `items` it's given. A list hardly longer than `limit` is shown whole,
	as the button would take the place of the one or two it hides. So is one that grows on the page,
	so that what was just added is in sight, one that's printed, and any without JavaScript.
-->
<script lang="ts" generics="T">
	import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
	import ChevronUpIcon from "@lucide/svelte/icons/chevron-up";
	import { flushSync, type Snippet } from "svelte";

	import { formatNumber } from "#lib/i18n/index.ts";

	let {
		items,
		label,
		limit = 5,
		children,
	}: {
		items: readonly T[];
		/** What's in it, for who hears the button without seeing the list: "Sites". */
		label: string;
		limit?: number;
		children: Snippet<[readonly T[]]>;
	} = $props();

	/** How many over the limit are still shown. */
	const SLACK = 2;

	let all = $state(false);
	let printing = $state(false);
	const long = $derived(items.length > limit + SLACK);
	const action = $derived(
		all ? m.common_show_fewer() : m.common_show_all({ count: formatNumber(items.length) }),
	);
	const folded = $derived(long && !all && !printing);

	// svelte-ignore state_referenced_locally
	let known = items.length;
	$effect.pre(() => {
		if (items.length > known) all = true;
		known = items.length;
	});
</script>

<!-- The browser lays out the print right after `beforeprint`. -->
<svelte:window
	onbeforeprint={() => flushSync(() => (printing = true))}
	onafterprint={() => (printing = false)}
/>

{@render children(folded ? items.slice(0, limit) : items)}
{#if long}
	<noscript>{@render children(items.slice(limit))}</noscript>
	<Button
		variant="ghost"
		size="sm"
		class="self-start print:hidden noscript:hidden"
		aria-expanded={all}
		aria-label="{action}: {label}"
		onclick={() => (all = !all)}
		data-show-all
	>
		{#if all}
			<ChevronUpIcon data-icon="inline-start" />
		{:else}
			<ChevronDownIcon data-icon="inline-start" />
		{/if}
		{action}
	</Button>
{/if}
