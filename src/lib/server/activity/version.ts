import { and, desc, eq, isNull, ne, or } from "drizzle-orm";

import type { RecordRef } from "#lib/server/access/index.ts";
import { inTenant } from "#lib/server/auth/index.ts";
import type { Transaction } from "#lib/server/db/index.ts";
import { activity } from "#lib/server/db/schema.ts";

export async function newestEntry(tx: Transaction, { type, id }: RecordRef) {
	const subject = and(eq(activity.subjectType, type), eq(activity.subjectId, String(id)));
	const about =
		type === "order"
			? and(
					or(subject, and(eq(activity.parentType, type), eq(activity.parentId, String(id)))),
					ne(activity.subjectType, "order_photo"),
					ne(activity.action, "note_added"),
				)
			: subject;
	const [entry] = await tx
		.select({ id: activity.id, userName: activity.userName, userId: activity.userId })
		.from(activity)
		.where(and(inTenant(activity), about, isNull(activity.undoneAt), ne(activity.action, "undone")))
		.orderBy(desc(activity.id))
		.limit(1);
	return entry;
}

export async function isNewest(
	tx: Transaction,
	record: { type: string; id: number },
	entryId: number,
): Promise<boolean> {
	return (await newestEntry(tx, record))?.id === entryId;
}
