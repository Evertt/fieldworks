<!--
	@component
	A data table over a few jobs with a selection column, a row menu on each row and the bulk action
	bar, for `bulk-action-bar.svelte.spec.ts`. Its state isn't kept in the URL.
-->
<script lang="ts" module>
	export interface Job {
		id: number;
		name: string;
		status: "open" | "done";
	}
</script>

<script lang="ts">
	import { renderComponent } from "@tanstack/svelte-table";

	import BadgeSelect from "#lib/components/badge-select.svelte";
	import BulkActionBar from "#lib/components/data-table/bulk-action-bar.svelte";
	import type { BulkAction } from "#lib/components/data-table/bulk-actions.ts";
	import RowActions from "#lib/components/data-table/row-actions.svelte";
	import {
		createAppColumnHelper,
		createAppTable,
	} from "#lib/components/data-table/table.svelte.ts";

	let {
		jobs,
		onstatus,
		actions,
		matching,
	}: {
		jobs: Job[];
		onstatus?: (id: number, status: string) => void;
		actions: BulkAction<Job, any>[];
		/** As for a server-side table: all the rows that match. */
		matching?: { where: unknown; key: string; count: number };
	} = $props();

	const column = createAppColumnHelper<Job>();
	const columns = column.columns([
		column.display({
			id: "select",
			header: ({ header }) => renderComponent(header.SelectAllHeader),
			cell: ({ cell }) => renderComponent(cell.SelectCell),
			enableSorting: false,
			enableHiding: false,
		}),
		column.accessor("name", { meta: { label: "Name" } }),
		column.accessor("status", {
			meta: { label: "Status" },
			cell: ({ row, getValue }) =>
				onstatus
					? renderComponent(BadgeSelect, {
							current: { value: getValue(), label: getValue() },
							options: [
								{ value: "open", label: "open" },
								{ value: "done", label: "done" },
							],
							label: `Status of ${row.original.name}`,
							onchange: (status: string) => onstatus?.(row.original.id, status),
						})
					: getValue(),
		}),
		column.display({
			id: "actions",
			cell: ({ row }) => renderComponent(RowActions, { label: row.original.name }),
		}),
	]);

	const table = createAppTable({
		columns,
		get data() {
			return jobs;
		},
		getRowId: (row) => String(row.id),
		urlState: false,
	});
</script>

<Toaster />
<table.AppTable>
	<table.Table />
	<BulkActionBar {actions} {matching} />
</table.AppTable>
