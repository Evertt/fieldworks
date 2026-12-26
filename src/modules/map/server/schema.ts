import { integer, primaryKey, real } from "drizzle-orm/sqlite-core";

import { moment, tenantRef, tenantTable } from "#lib/server/db/columns.ts";
import { engineer } from "#lib/server/db/schema.ts";

/**
 * Whether an engineer lets the office see where they are, and where they last were: the one place
 * they were at when they last opened their work, never a trail. A row is an answer to the question;
 * without one they haven't been asked, or haven't answered.
 */
export const engineerPosition = tenantTable(
	"engineer_position",
	{
		engineerId: integer("engineer_id").notNull(),
		shares: integer("shares", { mode: "boolean" }).notNull(),
		/** In degrees. With `at`, all or none; cleared a day later, and when they stop sharing. */
		latitude: real("latitude"),
		longitude: real("longitude"),
		at: moment("at"),
	},
	(table) => [
		primaryKey({ columns: [table.organizationId, table.engineerId] }),
		tenantRef(table, table.engineerId, engineer, { onDelete: "cascade" }),
	],
	{ key: "own" },
);
