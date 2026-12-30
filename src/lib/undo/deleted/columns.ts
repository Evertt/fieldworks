import { renderComponent } from "@tanstack/svelte-table";

import { subjectTypeLabel } from "#lib/activity/index.ts";
import { brand } from "#lib/brand.ts";
import { withListColumns } from "#lib/components/data-table/list-definition.ts";
import RowActions from "#lib/components/data-table/row-actions.svelte";
import { createAppColumnHelper } from "#lib/components/data-table/table.svelte.ts";
import { formatDateTime } from "#lib/i18n/index.ts";

import { deletedList, kinds, subjects } from "./deleted-list.ts";
import type { deletedRows } from "./server/deleted.ts";

export type DeletedRow = Awaited<ReturnType<typeof deletedRows>>["rows"][number];
const systemUser = () => m.activity_system_user({ app: brand.name });
const column = createAppColumnHelper<DeletedRow>();

export function columns(types: readonly string[]) {
	const display = Object.fromEntries(
		kinds.map((kind) => [
			kind,
			{
				tone: "outline" as const,
				icon: subjects[kind].icon,
				get label() {
					return subjectTypeLabel(kind, subjects[kind]);
				},
			},
		]),
	);
	return withListColumns(deletedList, {
		select: column.select(),
		kind: column.enum<string>("kind", {
			values: types,
			display,
			enableGlobalFilter: false,
			meta: { card: "corner", label: m.settings_deleted_kind },
		}),
		name: column.accessor("name", {
			enableHiding: false,
			meta: { card: "title", label: m.settings_column_name },
		}),
		by: column.accessor("by", {
			enableGlobalFilter: false,
			cell: ({ getValue }) => (getValue() === null ? "—" : getValue() || systemUser()),
			meta: { label: m.settings_deleted_by, none: systemUser },
		}),
		deletedOn: column.accessor("deletedOn", {
			enableGlobalFilter: false,
			cell: ({ getValue }) => formatDateTime(getValue()),
			meta: { label: m.settings_deleted_on },
		}),
		keptUntil: column.accessor("keptUntil", {
			enableGlobalFilter: false,
			cell: ({ getValue }) => formatDateTime(getValue()),
			meta: { label: m.settings_deleted_until },
		}),
		actions: column.display({
			id: "actions",
			cell: ({ row }) => renderComponent(RowActions, { label: row.original.name }),
		}),
	});
}
