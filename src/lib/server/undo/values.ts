import { getTableColumns, sql, type SQL } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";

import type { Transaction } from "#lib/server/db/index.ts";

import type { CapturedRow } from "./operation.ts";

type Values = CapturedRow["values"];

// Keep SQLite's own values throughout: drizzle's column codecs expect e.g. Temporal objects.
export function readRows(tx: Transaction, table: SQLiteTable, where: SQL) {
	return tx.all<Values>(sql`select * from ${table} where ${where}`);
}

export async function insertRow(tx: Transaction, table: SQLiteTable, values: Values) {
	const columns = Object.values(getTableColumns(table)).filter((c) =>
		Object.hasOwn(values, c.name),
	);
	const names = sql.join(
		columns.map((c) => sql.identifier(c.name)),
		sql`, `,
	);
	const params = sql.join(
		columns.map((c) => sql`${values[c.name]}`),
		sql`, `,
	);
	await tx.run(sql`insert into ${table} (${names}) values (${params})`);
}
