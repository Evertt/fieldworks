import { and, desc, gt } from "drizzle-orm";

import { LISTED_SKIPS } from "#lib/components/data-table/bulk-actions.ts";
import type { ListQuery, ListWhere } from "#lib/components/data-table/list-definition.ts";
import { formatNumber } from "#lib/i18n/index.ts";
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
import { Refused } from "#lib/server/refused.ts";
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
	{ note, link = false }: { note?: string; link?: boolean } = {},
) {
	if (action === "erase" && "matching" in target)
		throw new Refused(m.common_bulk_not_for_all_matching());
	const { sql } = await deletedSql();
	const ids = await targetIds(target, () => sql);
	// Even explicit ids must pass the list scope before their labels can appear in a refusal.
	const records = await db
		.select({ id: deletion.id, label: deletion.subjectLabel })
		.from(deletion)
		.where(and(sql.scope(), idsInTenant(deletion, ids)))
		.orderBy(desc(deletion.createdAt), desc(deletion.id));
	let restored: Subject | undefined;
	const incomplete: string[] = [];
	const result = await forEachRecord(
		records,
		ids.length,
		(row) => row.label,
		async ({ id }) => {
			if (action === "erase") return eraseDeletion(id, { note });
			const { subject, leftOut } = await restoreDeletion(id, operations(), { note });
			restored = subject;
			if (leftOut) incomplete.push(subject.label);
		},
	);
	if (link && restored && result.done === 1 && (await mayRead(restored)))
		result.link = await linkTo({ ...restored, id: String(restored.id) });
	if (incomplete.length) {
		const shown = incomplete.slice(0, LISTED_SKIPS);
		const more = incomplete.length - shown.length;
		if (more) shown.push(m.common_bulk_more({ count: formatNumber(more) }));
		result.warning = m.settings_deleted_left_out({ labels: shown.join(", ") });
	}
	return result;
}
