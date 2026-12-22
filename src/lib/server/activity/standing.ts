import { and, isNull, ne, type SQLWrapper } from "drizzle-orm";

import { literal } from "#lib/server/db/parameters.ts";

/** For current state, leave out both a reversed change and the entry that reversed it. */
export const stillStands = (entry: { undoneAt: SQLWrapper; action: SQLWrapper }) =>
	and(isNull(entry.undoneAt), ne(entry.action, literal("undone")))!;
