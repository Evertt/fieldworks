import { and, desc, gt } from "drizzle-orm";

import type { ListQuery, ListWhere } from "#lib/components/data-table/list-definition.ts";
import { mayRead, visible } from "#lib/server/access/index.ts";
import { linkTo, type Subject } from "#lib/server/activity/index.ts";
import { idsInTenant, inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { activity, deletion } from "#lib/server/db/schema.ts";
import {
	forEachRecord,
	type ListSql,
	listTarget,
	type ListTarget,
	nocase,
	planList,
	targetIds,
} from "#lib/server/lists/index.ts";
import { operations } from "#lib/server/undo/operations.ts";
import { eraseDeletion, restoreDeletion } from "#lib/server/undo/restore.ts";

import { deletedList, kinds } from "../deleted-list.ts";

type Columns = typeof deletedList.columns;

async function deletedSql() {
	const allowed = await Promise.all(kinds.map((kind) => visible(kind, "change")));
	const types = kinds.filter((_, i) => allowed[i]);
	const sql: ListSql<Columns> = {
		list: deletedList,
		from: (fields) => db.select(fields).from(deletion).$dynamic(),
		columns: {
			kind: { filter: (values) => inList(deletion.subjectType, values) },
			name: { sort: nocase(deletion.subjectLabel) },
			deletedOn: { sort: [deletion.createdAt, deletion.id] },
			keptUntil: { sort: deletion.keptUntil },
		},
		search: [deletion.subjectLabel],
		id: deletion.id,
		scope: () =>
			and(
				inTenant(deletion),
				gt(deletion.keptUntil, Temporal.Now.instant()),
				inList(deletion.subjectType, types),
			)!,
	};
	return { sql, types };
}

export async function deletedRows(query: ListQuery<Columns>) {
	const { sql } = await deletedSql();
	return planList(sql, query).answer(
		db
			.select({
				id: deletion.id,
				kind: deletion.subjectType,
				name: deletion.subjectLabel,
				by: activity.userName,
				deletedOn: deletion.createdAt,
				keptUntil: deletion.keptUntil,
			})
			.from(deletion)
			.leftJoin(...tenantJoin(activity, deletion.entryId))
			.$dynamic(),
	);
}

export async function deletedFacets(where: ListWhere<Columns>) {
	const { sql, types } = await deletedSql();
	return { types, counts: await planList(sql, where).facets({ kind: deletion.subjectType }) };
}

export const deletionTarget = listTarget(deletedList.where);

export async function changeDeletions(
	action: "restore" | "erase",
	target: ListTarget<Columns>,
	note?: string,
) {
	const { sql } = await deletedSql();
	const ids = await targetIds(target, () => sql);
	// Even explicit ids must pass the list scope before their labels can appear in a refusal.
	const records = await db
		.select({ id: deletion.id, label: deletion.subjectLabel })
		.from(deletion)
		.where(and(sql.scope(), idsInTenant(deletion, ids)))
		.orderBy(desc(deletion.createdAt), desc(deletion.id));
	let restored: Subject | undefined;
	let incomplete = false;
	const result = await forEachRecord(
		records,
		ids.length,
		(row) => row.label,
		async ({ id }) => {
			if (action === "erase") return eraseDeletion(id, { note });
			const { subject, leftOut } = {
				subject: await restoreDeletion(id, operations(), { note }),
				leftOut: false,
			};
			restored = subject;
			incomplete ||= leftOut;
		},
		action === "restore",
	);
	if (restored && result.done === 1 && (await mayRead(restored)))
		result.link = await linkTo({ ...restored, id: String(restored.id) });
	if (incomplete) result.warning = m.settings_deleted_left_out();
	return result;
}
