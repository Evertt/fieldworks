import { index, integer, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import {
	day,
	moment,
	optionalTenantColumns,
	optionalTenantRef,
	tenantRef,
	tenantTable,
} from "#lib/server/db/columns.ts";
import { engineer, orderTime } from "#lib/server/db/schema.ts";

export const workforceOption = tenantTable(
	"workforce_option",
	{
		name: text("name").notNull(),
		leave: integer("leave", { mode: "boolean" }).notNull(),
		paid: integer("paid", { mode: "boolean" }).notNull().default(false),
		approval: integer("approval", { mode: "boolean" }).notNull().default(false),
		active: integer("active", { mode: "boolean" }).notNull().default(true),
	},
	(t) => [index("workforce_option_name").on(t.organizationId, t.name)],
	{ referenced: true },
);

export const workforceContract = tenantTable(
	"workforce_contract",
	{
		engineerId: integer("engineer_id").notNull(),
		year: integer("year").notNull(),
		weekly: integer("weekly").notNull(),
		allowance: integer("allowance").notNull(),
	},
	(t) => [
		tenantRef(t, t.engineerId, engineer),
		uniqueIndex("workforce_contract_year").on(t.organizationId, t.engineerId, t.year),
	],
);

export const workforceTime = tenantTable(
	"workforce_time",
	{
		engineerId: integer("engineer_id").notNull(),
		projectId: integer("project_id"),
		gap: text("gap", { enum: ["break", "workshop", "parts", "other"] }),
		day: day("day").notNull(),
		start: text("start"),
		end: text("end"),
		minutes: integer("minutes").notNull(),
		correctionMinutes: integer("correction_minutes").notNull().default(0),
		travel: integer("travel").notNull(),
		distance: integer("distance").notNull(),
		description: text("description"),
	},
	(t) => [
		tenantRef(t, t.engineerId, engineer),
		tenantRef(t, t.projectId, workforceOption),
		index("workforce_time_worker").on(t.organizationId, t.engineerId, t.day),
		index("workforce_time_project").on(t.organizationId, t.projectId),
	],
);

/** No type means sickness. End is inclusive for leave and the first day back for illness. */
export const workforceAbsence = tenantTable(
	"workforce_absence",
	{
		engineerId: integer("engineer_id").notNull(),
		typeId: integer("type_id"),
		start: day("start").notNull(),
		end: day("end"),
		minutes: integer("minutes"),
		paid: integer("paid", { mode: "boolean" }).notNull(),
		state: text("state").$type<"pending" | "approved" | "rejected" | "withdrawn">().notNull(),
		reason: text("reason"),
	},
	(t) => [
		tenantRef(t, t.engineerId, engineer),
		tenantRef(t, t.typeId, workforceOption),
		index("workforce_absence_worker").on(t.organizationId, t.engineerId, t.start),
		index("workforce_absence_type").on(t.organizationId, t.typeId),
	],
);

/** The confirmed journey stays with this engineer, even if the visit is reassigned. Removing the visit
 * clears only its link. The normal deletion snapshot restores that link on Undo. */
export const workforceJourney = tenantTable(
	"workforce_journey",
	{
		engineerId: integer("engineer_id").notNull(),
		day: day("day").notNull(),
		...optionalTenantColumns("entry"),
		leg: text("leg", { enum: ["outbound", "back"] }).notNull(),
		minutes: integer("minutes"),
		distance: integer("distance"),
		startedAt: moment("started_at"),
		endedAt: moment("ended_at"),
		/** The accepted company leg survives a later correction and its reset. Its order and previous
		 * stop are kept without a reference, so they outlive both. */
		companyOrderId: integer("company_order_id"),
		companySiteId: integer("company_site_id"),
		companyMinutes: integer("company_minutes"),
		companyDistance: integer("company_distance"),
		source: text("source", { enum: ["manual", "skipped", "company"] }).notNull(),
	},
	(t) => [
		tenantRef(t, t.engineerId, engineer),
		...optionalTenantRef(t, "entry", orderTime),
		uniqueIndex("workforce_journey_company").on(
			t.organizationId,
			t.engineerId,
			t.day,
			t.companyOrderId,
			t.companySiteId,
		),
		uniqueIndex("workforce_journey_leg").on(t.organizationId, t.engineerId, t.entryId, t.leg),
	],
);
