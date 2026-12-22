import { index, integer, text, primaryKey } from "drizzle-orm/sqlite-core";

import type { LoggedType } from "#lib/activity/index.ts";
import type { Json } from "#lib/server/undo/operation.ts";

import { user } from "../auth.schema.ts";
import { createdAt, moment, momentMs, tenantTable, tenantRef } from "../columns.ts";

const record = () => ({
	subjectType: text("subject_type").$type<LoggedType>().notNull(),
	subjectId: integer("subject_id").notNull(),
	subjectLabel: text("subject_label").notNull(),
	entryId: integer("entry_id").notNull(),
	createdAt: createdAt(),
});

export const deletion = tenantTable(
	"deletion",
	{
		...record(),
		/**
		 * The operation whose `undo` puts it back: any removal's, or the record's own (an order's).
		 * The default is only for the migration that added the column: a new row always names its own.
		 */
		operation: text("operation").notNull().default("record.delete"),
		keptUntil: moment("kept_until").notNull(),
	},
	(t) => [index("deletion_kept").on(t.organizationId, t.keptUntil)],
	{ referenced: true },
);

export const deletionRow = tenantTable(
	"deletion_row",
	{
		deletionId: integer("deletion_id").notNull(),
		position: integer("position").notNull(),
		tableName: text("table_name").notNull(),
		cleared: integer("cleared", { mode: "boolean" }).notNull(),
		values: text("values", { mode: "json" }).$type<Record<string, Json>>().notNull(),
	},
	(t) => [
		primaryKey({ columns: [t.organizationId, t.deletionId, t.position] }),
		tenantRef(t, t.deletionId, deletion, { onDelete: "cascade" }),
		index("deletion_row_table").on(t.organizationId, t.tableName),
	],
	{ key: "own" },
);

export const undoStep = tenantTable(
	"undo_step",
	{
		...record(),
		token: text("token").notNull(),
		operation: text("operation").notNull(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		state: text("state", { mode: "json" }).$type<Json>().notNull(),
		modules: text("modules", { mode: "json" }).$type<string[]>().notNull(),
		deletionId: integer("deletion_id"),
		expiresAt: momentMs("expires_at"),
	},
	(t) => [
		tenantRef(t, t.deletionId, deletion, { onDelete: "cascade" }),
		index("undo_step_deletion").on(t.organizationId, t.deletionId),
		index("undo_step_token").on(t.organizationId, t.token),
		index("undo_step_user").on(t.userId),
	],
);
