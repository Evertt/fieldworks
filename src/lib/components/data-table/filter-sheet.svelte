<!--
	@component
	The toolbar's filters on a phone (`FilterMenu` is a desk's): a button with how many are on, and a
	sheet that lists them with what's chosen, each leading to its values in the same sheet.
-->
<script lang="ts">
	import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
	import ListFilterIcon from "@lucide/svelte/icons/list-filter";
	import type { Attachment } from "svelte/attachments";
	import { fly } from "svelte/transition";

	import { formatNumber } from "#lib/i18n/index.ts";
	import { motion } from "#lib/motion.ts";

	import { finePointer } from "../record-link/previews.ts";
	import { filterSummary, type TableFilter, type TableFilters } from "./filters.svelte.ts";
	import ListSheet from "./list-sheet.svelte";

	let { filters }: { filters: TableFilters } = $props();

	let open = $state(false);
	/** The filter whose values are shown instead of the list. */
	let picked = $state.raw<TableFilter>();
	const count = $derived(filters.active.length);
	/** The filter one came back from, whose row has the focus again. */
	let last: string | undefined;

	/** All of them off, also those the list starts with (its Reset puts it back as it starts). */
	function clearAll() {
		for (const filter of filters.active) filter.clear();
	}

	function goBack() {
		last = picked?.columnId;
		picked = undefined;
	}

	/**
	 * On the picked filter's values: focuses what the filter marks for it, else its first input. A
	 * finger's phone would bring up its keyboard for an input, so there it's the values themselves.
	 */
	const focusValues: Attachment<HTMLElement> = (node) => {
		const input = finePointer.current ? node.querySelector<HTMLElement>("input") : null;
		(node.querySelector<HTMLElement>("[data-filter-autofocus]") ?? input ?? node).focus();
	};
	const focusLast: Attachment<HTMLElement> = (node) => {
		if (last) node.querySelector<HTMLElement>(`[data-filter="${last}"]`)?.focus();
		last = undefined;
	};
</script>

<ListSheet
	bind:open={
		() => open,
		(next) => {
			open = next;
			if (next) picked = undefined;
		}
	}
	title={picked?.title ?? m.common_table_filter()}
	description={m.common_table_filter_sheet()}
	onback={picked && goBack}
	onclear={picked
		? picked.chosen.length
			? () => picked?.clear()
			: undefined
		: count
			? clearAll
			: undefined}
>
	{#snippet trigger({ props })}
		<Button
			{...props}
			variant="outline"
			size="icon"
			class="relative shrink-0"
			aria-label={count
				? m.common_table_filter_on({ count: formatNumber(count) })
				: m.common_table_filter()}
			data-filter-sheet
		>
			<ListFilterIcon />
			{#if count}
				<span
					class="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs font-semibold text-primary-foreground tabular-nums"
					aria-hidden="true"
				>
					{formatNumber(count)}
				</span>
			{/if}
		</Button>
	{/snippet}
	{#if picked}
		<div
			class="min-h-60 outline-none"
			role="group"
			aria-label={picked.title}
			tabindex="-1"
			in:fly={motion({ x: 40, opacity: 0.3 })}
			{@attach focusValues}
		>
			{@render picked.content()}
		</div>
	{:else}
		<ul
			class="flex flex-col divide-y"
			in:fly={motion({ x: last ? -40 : 0, opacity: last ? 0.3 : 1 })}
			{@attach focusLast}
		>
			{#each filters.all as filter (filter.columnId)}
				<li>
					<button
						type="button"
						class="flex min-h-12 w-full items-center gap-3 text-left text-base outline-none focus-visible:bg-muted active:bg-muted"
						onclick={() => (picked = filter)}
						data-filter={filter.columnId}
					>
						<span class="shrink-0">{filter.title}</span>
						<span class="min-w-0 flex-1 truncate text-right text-primary"
							>{filterSummary(filter)}</span
						>
						<ChevronRightIcon class="size-4 shrink-0 text-muted-foreground" />
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</ListSheet>
