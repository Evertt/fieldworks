import { and, eq, getTableName, sql, type SQL } from "drizzle-orm";
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";

import {
	formatCode,
	type NumberFormat,
	type NumberKind,
	numberFormats,
	sequenceStart,
} from "#lib/numbering.ts";

import { inTenant, type TenantTable } from "./auth/session.ts";
import type { Transaction } from "./db/index.ts";
import { customer, deletionRow, order } from "./db/schema.ts";
import { Refused } from "./refused.ts";

/** What numbers a kind of record: its format, and the tenant table and column that hold them. */
export interface NumberTarget {
	format: NumberFormat;
	table: SQLiteTable & TenantTable;
	column: SQLiteColumn;
}

/**
 * The core's kinds (see `numberFormats`). A module passes a `NumberTarget` of its own, with its
 * table, to `nextNumber()` instead.
 */
const coreTargets: Record<NumberKind, NumberTarget> = {
	customer: { format: numberFormats.customer, table: customer, column: customer.code },
	order: { format: numberFormats.order, table: order, column: order.number },
};

/**
 * The current tenant's next code or number of `kind` (see `numberFormats`, or a module's own
 * `NumberTarget`): one more than the highest live or kept sequence. Call it in the transaction that
 * inserts the record, so two requests cannot pick the same one (see `serialize.ts`).
 */
export async function nextNumber(tx: Transaction, kind: NumberKind | NumberTarget) {
	const { format, table, column } = typeof kind === "string" ? coreTargets[kind] : kind;
	// Imported orders retain their original numbers. Count their trailing decimal
	// sequence even when they have no ORD-year prefix, including while held for Undo.
	const sequence = (value: SQLiteColumn | SQL) =>
		kind === "order"
			? sql<
					number | null
				>`cast(max(cast(substr(${value}, length(rtrim(${value}, '0123456789')) + 1) as integer)) as real)`
			: sql<
					number | null
				>`cast(max(cast(substr(${value}, ${sequenceStart(format)}) as integer)) as real)`;
	const [row] = await tx
		.select({
			last: sequence(column),
		})
		.from(table)
		.where(inTenant(table));
	const number = sql`json_extract(${deletionRow.values}, ${"$." + column.name})`;
	const [kept] = await tx
		.select({
			last: sequence(number),
		})
		.from(deletionRow)
		.where(and(inTenant(deletionRow), eq(deletionRow.tableName, getTableName(table))));
	const next = Math.max(row?.last ?? 0, kept?.last ?? 0) + 1;
	if (!Number.isSafeInteger(next)) throw new Refused(m.common_number_exhausted());
	return formatCode(format, next);
}
