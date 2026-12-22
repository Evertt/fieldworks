<script lang="ts">
	import type { RemoteQuery } from "$app/server";
	import ArchiveRestoreIcon from "@lucide/svelte/icons/archive-restore";
	import Trash2Icon from "@lucide/svelte/icons/trash-2";
	import { untrack } from "svelte";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import type { BulkAction } from "#lib/components/data-table/bulk-actions.ts";
	import ListLayout from "#lib/components/data-table/list-layout.svelte";
	import { createServerTable } from "#lib/components/data-table/server-table.svelte.ts";
	import { formatNumber } from "#lib/i18n/index.ts";

	import { columns, type DeletedRow } from "./columns.ts";
	import { deletedList, kinds } from "./deleted-list.ts";
	import type { deletedRows, deletedFacets } from "./server/deleted.ts";

	type Rows = Awaited<ReturnType<typeof deletedRows>>;
	type Facets = Awaited<ReturnType<typeof deletedFacets>>;
	type Where = Parameters<typeof deletedFacets>[0];
	type Action = BulkAction<DeletedRow, Where>;
	let {
		first,
		facets,
		fetch,
		counts,
		restore,
		erase,
	}: {
		first: Rows;
		facets: Facets;
		fetch: (query: Rows["query"]) => RemoteQuery<Rows>;
		/** Supply in a shell with the tenant's change feed. */
		counts?: (where: Where) => RemoteQuery<Facets>;
		restore: Action["run"];
		erase: Action["run"];
	} = $props();

	const table = createServerTable({
		list: deletedList,
		first: () => first,
		fetch: (query) => fetch(query),
		columns: untrack(() => columns(facets.types)),
	});

	if (untrack(() => counts))
		refreshOnActivity(
			() => Promise.all([table.pages.refresh(), counts!(table.where()).refresh()]),
			{ types: kinds },
		);

	const actions: Action[] = $derived([
		{
			id: "restore",
			label: m.settings_deleted_restore,
			icon: ArchiveRestoreIcon,
			run: restore,
			done: m.settings_deleted_restored,
		},
		{
			id: "erase",
			label: m.settings_deleted_erase,
			icon: Trash2Icon,
			matching: false,
			destructive: true,
			confirm: {
				title: (count) => {
					const one = count === 1 && table.table.getFilteredSelectedRowModel().rows[0];
					return one
						? m.common_row_action_title({
								action: m.settings_deleted_erase(),
								label: one.original.name,
							})
						: m.settings_deleted_confirm({ count: formatNumber(count) });
				},
				description: m.settings_deleted_final,
			},
			run: erase,
			done: m.settings_deleted_erased,
		},
	]);
</script>

<ListLayout
	{table}
	facets={facets.counts}
	{actions}
	searchLabel={m.settings_deleted_search()}
	emptyTitle={m.settings_deleted_empty()}
/>
