import { is } from "drizzle-orm";
import { getTableConfig, SQLiteTable } from "drizzle-orm/sqlite-core";

import * as modules from "#lib/server/db/modules.gen.ts";
import * as core from "#lib/server/db/schema.ts";
import { rows } from "#unit/lib/server/harness/index.ts";

export async function tenantDump(
	organizationId: string,
	{ except = [] }: { except?: string[] } = {},
) {
	const skip = new Set(["activity", "undo_step", "deletion", "deletion_row", ...except]);
	const dump: Record<string, unknown[]> = {};
	for (const table of Object.values({ ...core, ...modules })) {
		if (!is(table, SQLiteTable)) continue;
		const { name, columns, primaryKeys } = getTableConfig(table);
		if (skip.has(name)) continue;
		const key = primaryKeys[0]?.columns ?? columns.filter((c) => c.primary);
		const where = columns.some((c) => c.name === "organization_id")
			? "organization_id = ?"
			: name === "contract_equipment"
				? "contract_id in (select id from contract where organization_id = ?)"
				: name === "organization"
					? "id = ?"
					: undefined;
		if (!where) continue;
		dump[name] = await rows(
			`select * from "${name}" where ${where} order by ${key.map((c) => `"${c.name}"`).join(",")}`,
			[organizationId],
		);
	}
	return dump;
}
