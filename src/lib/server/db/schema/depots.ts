import { sql } from "drizzle-orm";
import { real, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { tenantTable } from "../columns.ts";

/** A shared business base with a map point confirmed by a manager. */
export const depot = tenantTable(
	"depot",
	{
		name: text("name").notNull(),
		address: text("address").notNull(),
		latitude: real("latitude").notNull(),
		longitude: real("longitude").notNull(),
	},
	(table) => [
		uniqueIndex("depot_organization_name").on(table.organizationId, sql`lower(${table.name})`),
	],
	{ referenced: true },
);
