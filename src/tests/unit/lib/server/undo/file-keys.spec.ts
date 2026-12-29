/**
 * The sweeps delete a stored file that neither a row nor a kept one names, and a kept row is asked
 * by its `object_key` (`heldKeys()`). A file under another column's name would be deleted while its
 * record can still be restored.
 */
import { is } from "drizzle-orm";
import { getTableConfig, SQLiteTable } from "drizzle-orm/sqlite-core";
import { expect, test } from "vite-plus/test";

import * as modules from "#lib/server/db/modules.gen.ts";
import * as core from "#lib/server/db/schema.ts";

/** Columns named like a file's key that hold something else. */
const others = {
	"user.image": "better-auth's: a picture's address, never stored here",
	"equipment_document.filename": "what a download is called",
	"location_document.filename": "what a download is called",
	"order_document.filename": "what a download is called",
	"order_photo_unit.photo_id": "an order photo linked to equipment",
	"checklist_photo.photo_id": "an order photo linked to an inspection point",
	"order_creation.client_key": "the retry key of a new order",
	"workforce_journey.company_key": "the originating order, day and previous stop of company travel",
	"time_receipt.client_key": "the retry key of an assisted time entry",
	"order_note.client_key": "the retry key of a queued note",
	"partner_share.selected_photos": "ids of selected photos",
	"partner_share.key": "what makes a partner's request the same one",
	"partner_share.path": "which partners an order came through",
	"partnership.key": "the code partners connect with",
	"saved_view.table_key": "which table a view is of",
	"table_memory.table_key": "which table is remembered",
	"dock_position.key_id": "a door's key",
	"dock_position.key_storage_unit": "a door's key",
	"dock_state.key_location": "a door's key",
	"automation_run.key": "what makes an automation's run the same one",
	"energy_alert.key": "what makes an alert the same one",
};

test("a column that holds a stored file's key is named object_key", () => {
	const tables = Object.values({ ...core, ...modules })
		.filter((table) => is(table, SQLiteTable))
		.map((table) => getTableConfig(table));
	const suspects = tables.flatMap(({ name, columns }) =>
		columns
			.map((column) => column.name)
			.filter((column) => /key|file|photo|image|picture|blob|attachment|upload|path/.test(column))
			.filter((column) => column !== "object_key")
			.map((column) => `${name}.${column}`),
	);
	expect(
		suspects.toSorted(),
		"Name a stored file's key object_key, or say here what the column holds instead.",
	).toEqual(Object.keys(others).toSorted());
	// A file's type is stored beside its key.
	for (const { name, columns } of tables) {
		const names = columns.map((column) => column.name);
		if (names.includes("content_type")) expect(names, name).toContain("object_key");
	}
});
