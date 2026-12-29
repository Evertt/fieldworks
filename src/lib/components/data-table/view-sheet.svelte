<!--
	@component
	How a list is shown, on a phone (`ViewOptions` is a desk's): a button and a sheet with what it's
	sorted by, the groups, the saved views (`children`), the density and which columns its cards have.
-->
<script lang="ts">
	import ArrowDownIcon from "@lucide/svelte/icons/arrow-down";
	import ArrowUpIcon from "@lucide/svelte/icons/arrow-up";
	import DownloadIcon from "@lucide/svelte/icons/download";
	import Settings2Icon from "@lucide/svelte/icons/settings-2";
	import type { Snippet } from "svelte";

	import FilterChips from "../filter-chips.svelte";
	import { densities, densityLabels, parseDensity, tableDensity } from "./density.svelte.ts";
	import { columnLabel } from "./features.ts";
	import { groupExpansion } from "./group-expansion.svelte.ts";
	import ListSheet from "./list-sheet.svelte";
	import { sheetDownload } from "./sheet-download.svelte.ts";
	import { useTableContext } from "./table.svelte.ts";

	let { children }: { /** The saved views. */ children?: Snippet } = $props();

	const id = $props.id();
	const table = useTableContext();
	const all = $derived(table.getAllLeafColumns());
	const sortable = $derived(all.filter((column) => column.getCanSort()));
	const groupable = $derived(all.filter((column) => column.getCanGroup()));
	const columns = $derived(all.filter((column) => column.accessorFn && column.getCanHide()));
	const groupedBy = $derived(table.atoms.grouping.get()[0] ?? null);
	const expansion = groupExpansion(table);
	const download = sheetDownload(table);
</script>

<ListSheet
	title={m.common_table_view()}
	description={m.common_table_view_sheet()}
	done={m.common_close()}
>
	{#snippet trigger({ props })}
		<Button
			{...props}
			variant="outline"
			size="icon"
			class="shrink-0"
			aria-label={m.common_table_view()}
			data-view-sheet
		>
			<Settings2Icon />
		</Button>
	{/snippet}
	<div class="flex flex-col gap-6">
		{@render children?.()}
		{#if sortable.length}
			<section class="flex flex-col gap-2" aria-labelledby="{id}-sort">
				<h3 id="{id}-sort" class="section-label">{m.common_table_sort_by()}</h3>
				<div class="-mx-1 flex [scrollbar-width:none] gap-2 overflow-x-auto p-1" data-filter-chips>
					{#each sortable as column (column.id)}
						{const sorted = $derived(column.getIsSorted())}
						<!-- Again turns it around. -->
						<button
							type="button"
							aria-pressed={!!sorted}
							class={[
								"inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
								sorted ? "border-primary/40 bg-accent text-accent-foreground" : "bg-card",
							]}
							onclick={() => table.setSorting([{ id: column.id, desc: sorted === "asc" }])}
							data-sort={column.id}
						>
							{columnLabel(column)}
							{#if sorted}
								{#if sorted === "asc"}
									<ArrowUpIcon class="size-4" aria-hidden="true" />
								{:else}
									<ArrowDownIcon class="size-4" aria-hidden="true" />
								{/if}
								<span class="sr-only">
									{sorted === "asc"
										? m.common_table_sorted_ascending()
										: m.common_table_sorted_descending()}
								</span>
							{/if}
						</button>
					{/each}
				</div>
			</section>
		{/if}
		{#if groupable.length}
			<section class="flex flex-col gap-2">
				<h3 class="section-label">{m.common_table_group_by()}</h3>
				<FilterChips
					label={m.common_table_group_by()}
					options={groupable.map((column) => ({ value: column.id, label: columnLabel(column) }))}
					value={groupedBy}
					all={{ label: m.common_table_group_none() }}
					onchange={(value) => table.setGrouping(value ? [value] : [])}
				/>
				{#if groupedBy}
					<div class="flex flex-wrap gap-2">
						<Button variant="outline" size="sm" onclick={() => expansion.setAll(groupedBy, false)}>
							{m.common_table_group_expand_all()}
						</Button>
						<Button variant="outline" size="sm" onclick={() => expansion.setAll(groupedBy, true)}>
							{m.common_table_group_collapse_all()}
						</Button>
					</div>
				{/if}
			</section>
		{/if}
		<section class="flex flex-col gap-2">
			<h3 class="section-label">{m.common_table_density()}</h3>
			<FilterChips
				label={m.common_table_density()}
				options={densities.map((value) => ({ value, label: densityLabels[value]() }))}
				value={tableDensity.current}
				onchange={(value) => value && (tableDensity.current = parseDensity(value))}
			/>
		</section>
		{#if columns.length}
			<section class="flex flex-col gap-1" aria-labelledby="{id}-columns">
				<h3 id="{id}-columns" class="section-label">{m.common_table_toggle_columns()}</h3>
				{#each columns as column (column.id)}
					<label class="flex min-h-11 items-center justify-between gap-3">
						{columnLabel(column)}
						<Switch
							checked={column.getIsVisible()}
							onCheckedChange={(value) => column.toggleVisibility(value)}
						/>
					</label>
				{/each}
			</section>
		{/if}
		{#if download}
			<Button variant="outline" onclick={() => download.start()} disabled={download.disabled}>
				<DownloadIcon data-icon="inline-start" />
				{m.common_table_download()}
			</Button>
		{/if}
	</div>
</ListSheet>
