import { integer } from "drizzle-orm/sqlite-core";

import { tenantTable } from "#lib/server/db/columns.ts";

/** Cents per hour, kilometre or order. Zero leaves the charge off. */
export const chargeSettings = tenantTable(
	"charge_settings",
	{
		companyTravel: integer("company_travel", { mode: "boolean" }).notNull().default(false),
		travel: integer("travel").notNull().default(0),
		distance: integer("distance").notNull().default(0),
		callOut: integer("call_out").notNull().default(0),
		extra: integer("extra").notNull().default(0),
	},
	() => [],
	{ key: "tenant" },
);
