<!--
	@component
	Search, a Filter button whose menu lists the filters (`children`: `FacetedFilter`s,
	`RecordFilter`s and range filters, which register themselves and render nothing), the active filters as pills in
	a row that scrolls sideways, a reset button when anything is filtered, extra `actions`, the
	saved views and the column visibility menu. One row on a desktop screen. On a phone the search box
	has two buttons beside it, for a sheet of the filters (`FilterSheet`) and one of how the list is
	shown, with the saved views (`ViewSheet`); the pills have a row of their own.
-->
<script lang="ts">
	import SearchIcon from "@lucide/svelte/icons/search";
	import XIcon from "@lucide/svelte/icons/x";
	import type { Snippet } from "svelte";
	import { flip } from "svelte/animate";
	import { MediaQuery } from "svelte/reactivity";
	import { scale } from "svelte/transition";

	import { motion } from "#lib/motion.ts";

	import { fadeEdges } from "./fade-edges.ts";
	import FilterMenu from "./filter-menu.svelte";
	import FilterPill from "./filter-pill.svelte";
	import FilterSheet from "./filter-sheet.svelte";
	import { provideTableFilters } from "./filters.svelte.ts";
	import RowCount from "./row-count.svelte";
	import { useTableContext } from "./table.svelte.ts";
	import { tableUrlSync } from "./url-sync.svelte.ts";
	import ViewSheet from "./view-sheet.svelte";
	import ViewsMenu from "./views-menu.svelte";

	let {
		searchLabel = m.common_table_search(),
		views = true,
		children,
		actions,
	}: {
		searchLabel?: string;
		/** Whether it has the saved views, which are a member's. */
		views?: boolean;
		children?: Snippet;
		actions?: Snippet;
	} = $props();

	const table = useTableContext();
	const filters = provideTableFilters();
	const globalFilter = $derived(table.atoms.globalFilter.get() ?? "");
	/** Where the rows are cards (`cards.css`). */
	const onPhone = new MediaQuery("(width < 40rem)", false);
	const isFiltered = $derived(table.atoms.columnFilters.get().length > 0 || globalFilter !== "");
</script>

<div class="flex flex-wrap items-center gap-2 sm:flex-nowrap">
	<InputGroup.Root class="w-0 min-w-32 flex-1 sm:w-48 sm:flex-none sm:shrink-0">
		<InputGroup.Addon>
			<SearchIcon />
		</InputGroup.Addon>
		<InputGroup.Input
			placeholder={searchLabel}
			aria-label={searchLabel}
			value={globalFilter}
			oninput={(event) => table.setGlobalFilter(event.currentTarget.value)}
		/>
	</InputGroup.Root>
	{@render children?.()}
	{#if filters.all.length}
		{#if onPhone.current}
			<FilterSheet {filters} />
		{:else}
			<FilterMenu {filters} />
		{/if}
	{/if}
	{#if onPhone.current}
		<ViewSheet>
			{#if views}<ViewsMenu />{/if}
		</ViewSheet>
	{/if}
	{#if isFiltered}
		<!-- Its edges fade out while there's more to scroll to that way (see `fade-edges.ts`). -->
		<div
			class="relative order-last -my-1 flex min-w-0 flex-1 basis-full [scrollbar-width:thin] items-center gap-2 overflow-x-auto [mask-image:linear-gradient(to_right,transparent,black_var(--fade-start),black_calc(100%-var(--fade-end)),transparent)] py-1 [--fade-end:0px] [--fade-start:0px] data-fade-end:[--fade-end:2rem] data-fade-start:[--fade-start:2rem] sm:order-none sm:basis-0"
			{@attach fadeEdges}
		>
			{#each filters.active as filter (filter.columnId)}
				<div
					class="shrink-0"
					in:scale={motion({ start: 0.8 })}
					out:scale={motion({ start: 0.8 })}
					animate:flip={motion({})}
				>
					<FilterPill {filter} />
				</div>
			{/each}
			<Button
				variant="ghost"
				size="sm"
				class="shrink-0"
				onclick={() => {
					table.resetColumnFilters();
					table.resetGlobalFilter();
					// A fresh start: no view's changes (see `saved-views.svelte`).
					const sync = tableUrlSync(table);
					if (sync) sync.viewId = undefined;
				}}
			>
				{m.common_table_reset()}
				<XIcon data-icon="inline-end" />
			</Button>
		</div>
	{/if}
	<!-- On a phone, wraps rather than widen the page when the actions don't fit one row. -->
	<div
		class="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2 max-sm:not-has-[>:not(p)]:contents sm:shrink-0 sm:flex-nowrap"
	>
		<RowCount />
		{@render actions?.()}
		{#if !onPhone.current}
			{#if views}
				<ViewsMenu />
			{/if}
			<table.ViewOptions />
		{/if}
	</div>
</div>
