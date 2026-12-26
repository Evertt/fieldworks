<!--
	@component
	Menu to show and hide the table's hideable columns, to group the rows by a column (see
	`grouping.ts`) and expand or collapse the groups, to choose the tables' density, and to download the
	list as a spreadsheet (`sheet.ts`).
-->
<script lang="ts">
	import DownloadIcon from "@lucide/svelte/icons/download";
	import Settings2Icon from "@lucide/svelte/icons/settings-2";

	import { saveCsv } from "#lib/csv.ts";
	import { currentDay } from "#lib/dates.ts";

	import { ran } from "../form/submitted.ts";
	import { densities, parseDensity, tableDensity } from "./density.svelte.ts";
	import { columnLabel } from "./features.ts";
	import { groupExpansion } from "./group-expansion.svelte.ts";
	import { getAllRows, hasAllRows, toSheet } from "./sheet.ts";
	import { useTableContext } from "./table.svelte.ts";

	const table = useTableContext();
	const columns = $derived(
		table.getAllLeafColumns().filter((column) => column.accessorFn && column.getCanHide()),
	);
	const groupable = $derived(table.getAllLeafColumns().filter((column) => column.getCanGroup()));
	/** The column the rows are grouped by, or `""` for none. */
	const groupedBy = $derived(table.atoms.grouping.get()[0] ?? "");
	const expansion = groupExpansion(table);

	// (The mobile app can't save a file the page makes.)
	const allRows = !__MOBILE_BACKEND__ && hasAllRows() ? getAllRows() : undefined;
	let downloading = $state(false);
	async function download() {
		downloading = true;
		await ran(async () => {
			const rows = await allRows!();
			saveCsv(toSheet(table.getAllLeafColumns(), rows), `${document.title} ${currentDay()}`);
		}, m.common_table_download_failed());
		downloading = false;
	}

	const densityLabels = {
		comfortable: m.common_table_density_comfortable,
		compact: m.common_table_density_compact,
	};
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<Button {...props} variant="outline" size="sm">
				<Settings2Icon data-icon="inline-start" />
				{m.common_table_view()}
			</Button>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="end" class="w-44">
		<DropdownMenu.Group>
			<DropdownMenu.Label>{m.common_table_toggle_columns()}</DropdownMenu.Label>
			<DropdownMenu.Separator />
			{#each columns as column (column.id)}
				<DropdownMenu.CheckboxItem
					checked={column.getIsVisible()}
					onCheckedChange={(value) => column.toggleVisibility(value)}
					closeOnSelect={false}
				>
					{columnLabel(column)}
				</DropdownMenu.CheckboxItem>
			{/each}
		</DropdownMenu.Group>
		{#if groupable.length}
			<DropdownMenu.Separator />
			<DropdownMenu.Group>
				<DropdownMenu.Sub>
					<DropdownMenu.SubTrigger>{m.common_table_group_by()}</DropdownMenu.SubTrigger>
					<DropdownMenu.SubContent class="w-44">
						<DropdownMenu.RadioGroup
							value={groupedBy}
							onValueChange={(value) => table.setGrouping(value ? [value] : [])}
						>
							<DropdownMenu.RadioItem value="" closeOnSelect={false}>
								{m.common_table_group_none()}
							</DropdownMenu.RadioItem>
							{#each groupable as column (column.id)}
								<DropdownMenu.RadioItem value={column.id} closeOnSelect={false}>
									{columnLabel(column)}
								</DropdownMenu.RadioItem>
							{/each}
						</DropdownMenu.RadioGroup>
					</DropdownMenu.SubContent>
				</DropdownMenu.Sub>
				{#if groupedBy}
					<DropdownMenu.Item onSelect={() => expansion.setAll(groupedBy, false)}>
						{m.common_table_group_expand_all()}
					</DropdownMenu.Item>
					<DropdownMenu.Item onSelect={() => expansion.setAll(groupedBy, true)}>
						{m.common_table_group_collapse_all()}
					</DropdownMenu.Item>
				{/if}
			</DropdownMenu.Group>
		{/if}
		<DropdownMenu.Separator />
		<DropdownMenu.Group>
			<DropdownMenu.Label>{m.common_table_density()}</DropdownMenu.Label>
			<DropdownMenu.RadioGroup
				value={tableDensity.current}
				onValueChange={(value) => (tableDensity.current = parseDensity(value))}
			>
				{#each densities as density (density)}
					<DropdownMenu.RadioItem value={density} closeOnSelect={false}>
						{densityLabels[density]()}
					</DropdownMenu.RadioItem>
				{/each}
			</DropdownMenu.RadioGroup>
		</DropdownMenu.Group>
		{#if allRows}
			<DropdownMenu.Separator />
			<DropdownMenu.Item onSelect={download} disabled={downloading}>
				<DownloadIcon />
				{m.common_table_download()}
			</DropdownMenu.Item>
		{/if}
	</DropdownMenu.Content>
</DropdownMenu.Root>
