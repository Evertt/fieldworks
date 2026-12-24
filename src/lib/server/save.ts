/** Saving a tenant's record, its edit check and its log entry in one (`docs/agents/kit.md`). */
import { and, eq, getTableColumns } from "drizzle-orm";
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";

import { recordActivity, type Subject } from "./activity/index.ts";
import { refuseIfChanged } from "./activity/version.ts";
import { currentTenant, inTenant } from "./auth/session.ts";
import type { Transaction } from "./db/index.ts";

/**
 * Save in the caller's transaction. Pass the tenant row read in that transaction for an
 * update and the version the editor saw (zero before the first entry). An import reads
 * and applies its changes together, without an intervening edit form.
 */
export async function saveAndLog<T extends SQLiteTable & { organizationId: SQLiteColumn }>(
	tx: Transaction,
	table: T,
	{
		before,
		values,
		type,
		label,
		parent,
		version,
		note,
		after = values,
		key,
	}: {
		before?: object | null;
		values: Partial<T["$inferInsert"]>;
		type: Subject["type"];
		label: string;
		parent?: Subject | null;
		version: number | undefined | "import";
		note?: string;
		/** When the form also replaces child rows, include those in the comparison. */
		after?: object;
		/** A record keyed by its owner instead of an auto-incrementing id. */
		key?: { column: SQLiteColumn; id: number };
	},
): Promise<number> {
	const target: SQLiteTable & { organizationId: SQLiteColumn } = table;
	const column = key?.column ?? getTableColumns(target).id;
	const write = async () => {
		if (!before)
			return tx
				.insert(target)
				.values({ ...values, organizationId: currentTenant().organizationId })
				.returning({ id: column });
		const id = key?.id ?? ("id" in before ? before.id : undefined);
		if (typeof id !== "number") throw new Error("Missing record id");
		if (version !== "import") await refuseIfChanged(tx, { type, id }, version ?? 0);
		return tx
			.update(target)
			.set(values)
			.where(and(inTenant(table), eq(column, id)))
			.returning({ id: column });
	};
	const [saved] = await write();
	const id = Number(saved.id);
	await recordActivity(tx, {
		action: before ? "updated" : "created",
		subject: { type, id, label },
		parent,
		before,
		after: before ? after : undefined,
		note,
	});
	return id;
}
