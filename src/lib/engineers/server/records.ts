import { asc } from "drizzle-orm";

import { inTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { engineer } from "#lib/server/db/schema.ts";
import { nocase, parseIds, type RecordSource } from "#lib/server/lists/index.ts";

/**
 * The tenant's engineers, for a list's engineer filter (`facetOptions()`): by name; their id is
 * the filter's value (`?engineer=12`).
 */
export const engineerRecords = (): RecordSource => ({
	from: (fields) => db.select(fields).from(engineer).$dynamic(),
	scope: () => inTenant(engineer),
	value: engineer.id,
	label: engineer.name,
	search: [engineer.name],
	sort: [nocase(engineer.name), asc(engineer.id)],
	parse: parseIds,
});
