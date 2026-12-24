/**
 * `defineDocuments()`, the same for every kind (units, locations, orders): who's refused, that a
 * refused or failed upload leaves no file, what each change logs on the parent, that deleting takes
 * the file, and the sweep. What one kind has of its own is in its domain's spec
 * (`equipment/server/documents.spec.ts`, `orders/server/details.spec.ts`).
 */
import { existsSync, readdirSync, utimesSync } from "node:fs";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, test, vi } from "vite-plus/test";

import * as units from "#lib/equipment/documents/documents.remote.ts";
import * as locations from "#lib/equipment/locations/documents.remote.ts";
import { locationDocuments, unitDocuments } from "#lib/equipment/server/documents.ts";
import * as orders from "#lib/orders/documents/documents.remote.ts";
import { orderDocuments } from "#lib/orders/server/documents.ts";
import { locationDocument } from "#lib/server/db/schema.ts";
import { demoPdf } from "#lib/server/db/seed/documents.ts";
import { defineDocuments } from "#lib/server/files/documents.ts";
import { locationDocumentPrefix } from "#lib/server/files/keys.ts";
import { GET as unitFile } from "#routes/documents/[id]/+server.ts";
import { GET as locationFile } from "#routes/documents/location/[id]/+server.ts";
import { GET as orderFile } from "#routes/documents/order/[id]/+server.ts";
import {
	as,
	asSystem,
	organizationId,
	rows,
	shltr,
	south,
	submit,
	value,
} from "#unit/lib/server/harness/index.ts";

const settings = await vi.hoisted(async () => {
	const [fs, os, path] = await Promise.all([
		import("node:fs"),
		import("node:os"),
		import("node:path"),
	]);
	return { photosFolder: fs.mkdtempSync(path.join(os.tmpdir(), "documents-")) };
});
vi.mock("#lib/server/files/settings.ts", () => ({ fileSettings: settings }));

afterAll(async () => {
	const { rmSync } = await import("node:fs");
	rmSync(settings.photosFolder, { recursive: true, force: true });
});

const tenant = organizationId("shltr");
const pdf = () => new File([demoPdf(["Plan"])], "plan.pdf", { type: "application/pdf" });

type Form = Parameters<typeof submit>[0];

/** Registrations the types refuse; never run. */
export function refused() {
	const kind = {
		type: "location_document",
		table: locationDocument,
		prefix: locationDocumentPrefix,
	} as const;
	const parent = { type: "location", find: () => Promise.reject(new Error("never run")) } as const;
	// @ts-expect-error a text column is no parent's id
	defineDocuments({ ...kind, parent: { ...parent, key: "description" }, fields: [] });
	// @ts-expect-error the size is a number, but no parent's id
	defineDocuments({ ...kind, parent: { ...parent, key: "size" }, fields: [] });
	// @ts-expect-error where the file is stored is nothing the office says
	defineDocuments({ ...kind, parent: { ...parent, key: "locationId" }, fields: ["objectKey"] });
	// @ts-expect-error nor is its parent
	defineDocuments({ ...kind, parent: { ...parent, key: "locationId" }, fields: ["locationId"] });
	defineDocuments({ ...kind, parent: { ...parent, key: "locationId" }, fields: ["description"] });
}

const kinds = [
	{
		type: "equipment_document",
		parent: { type: "equipment", table: "equipment", key: "equipment_id", field: "unitId" },
		folder: "equipment",
		kind: unitDocuments,
		remotes: units,
		serve: unitFile,
		cache: "private, max-age=86400",
		said: { kind: "manual" },
		next: { kind: "drawing" },
		changed: { kind: ["manual", "drawing"] },
	},
	{
		type: "location_document",
		parent: {
			type: "location",
			table: "equipment_location",
			key: "location_id",
			field: "locationId",
		},
		folder: "location-documents",
		kind: locationDocuments,
		remotes: locations,
		serve: locationFile,
		cache: "private, no-store",
		said: { description: "North" },
		next: { description: "South" },
		changed: { description: ["North", "South"] },
	},
	{
		type: "order_document",
		parent: { type: "order", table: '"order"', key: "order_id", field: "orderId" },
		folder: "order-documents",
		kind: orderDocuments,
		remotes: orders,
		serve: orderFile,
		cache: "private, no-store",
		said: {},
		next: { customerVisible: true },
		changed: { customerVisible: [false, true] },
	},
];

describe.each(kinds)("$type", ({ type, parent, folder, kind, remotes, serve, ...one }) => {
	const add = remotes.addDocument as unknown as Form;
	const edit = remotes.editDocument as unknown as Form;
	const remove = remotes.deleteDocument as unknown as Form;
	const at = join(settings.photosFolder, tenant, folder);
	const stored = () => (existsSync(at) ? readdirSync(at) : []);
	const kept = () => value<number>(`select count(*) from ${type}`);
	const logged = (id: number) =>
		rows<{ action: string; subject_label: string; parent_id: string; changes: string | null }>(
			`select action, subject_label, parent_type, parent_id, changes from activity
			 where subject_type = ? and subject_id = ? order by id`,
			[type, String(id)],
		);
	const newest = () => value<number>(`select max(id) from ${type}`);
	let parentId: number;
	const input = (title = "Plan") => ({
		[parent.field]: String(parentId),
		title,
		...one.said,
		file: pdf(),
	});

	beforeAll(async () => {
		parentId = await value<number>(
			`select id from ${parent.table} where organization_id = ? order by id limit 1`,
			[tenant],
		);
	});

	test("refuses who may not change the parent, and stores nothing", async () => {
		const before = await kept();
		expect(await as(shltr.engineer, () => submit(add, input()))).toMatchObject({ status: 403 });
		expect(await as(south.owner, () => submit(add, input()))).toMatchObject({ status: 404 });
		const text = new File(["text"], "plan.pdf");
		expect(await as(shltr.member, () => submit(add, { ...input(), file: text }))).toMatchObject({
			status: 400,
			issues: [{ path: ["file"] }],
		});
		expect(await kept()).toBe(before);
		expect(stored()).toEqual([]);
	});

	test("an upload that can't be recorded leaves no file, row or log", async () => {
		const before = await kept();
		await rows(`create trigger refuse_document before insert on activity
			when new.subject_type = '${type}' begin select raise(abort, 'refused'); end`);
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		try {
			await as(shltr.member, () => submit(add, input())).then(
				(answer) => expect(answer.status).toBe(500),
				(thrown: unknown) => expect(thrown).toBeInstanceOf(Error),
			);
		} finally {
			error.mockRestore();
			await rows("drop trigger refuse_document");
		}
		expect(await kept()).toBe(before);
		expect(stored()).toEqual([]);
	});

	test("logs adding, changing and deleting on the parent, and deletes the file last", async () => {
		expect(await as(shltr.member, () => submit(add, input()))).toMatchObject({ status: 200 });
		const id = await newest();
		const [file] = stored();
		expect(file).toMatch(/\.pdf$/);

		const response = await as(shltr.member, () => serve({ params: { id: String(id) } } as never));
		expect(response.headers.get("cache-control")).toBe(one.cache);

		const version = async () =>
			String(
				(await as(shltr.member, () => kind.list(parentId))).find((row) => row.id === id)!.version,
			);
		const change = {
			id: String(id),
			version: await version(),
			title: "Plan B",
			...one.said,
			...one.next,
		};
		expect(await as(south.owner, () => submit(edit, change))).toMatchObject({ status: 404 });
		expect(await as(shltr.member, () => submit(edit, change))).toMatchObject({ status: 200 });
		expect(await as(shltr.member, () => submit(edit, { ...change, title: "Stale" }))).toMatchObject(
			{ status: 400, issues: [{ path: ["version"] }] },
		);
		change.version = await version();
		// Saved as it was: nothing more in the log.
		expect(await as(shltr.member, () => submit(edit, change))).toMatchObject({ status: 200 });

		expect(await as(south.owner, () => submit(remove, { id: String(id) }))).toMatchObject({
			status: 404,
		});
		expect(stored()).toEqual([file]);
		expect(await as(shltr.member, () => submit(remove, { id: String(id) }))).toMatchObject({
			status: 200,
		});
		expect(stored()).toEqual([]);

		const entries = await logged(id);
		const on = { parent_type: parent.type, parent_id: String(parentId) };
		expect(entries).toMatchObject([
			{ action: "created", subject_label: "Plan", changes: null, ...on },
			{ action: "updated", subject_label: "Plan B", ...on },
			{ action: "deleted", subject_label: "Plan B", changes: null, ...on },
		]);
		expect(JSON.parse(entries[1].changes!)).toEqual({ title: ["Plan", "Plan B"], ...one.changed });
	});

	test("lists them by title, and sweeps only the files no row points to", async () => {
		for (const title of ["Zebra", "Aap"]) {
			expect(await as(shltr.member, () => submit(add, input(title)))).toMatchObject({
				status: 200,
			});
		}
		const listed = await as(shltr.member, () => kind.list(parentId));
		const own = listed.map(({ title }) => title).filter((title) => /^(?:Zebra|Aap)$/.test(title));
		expect(own).toEqual(["Aap", "Zebra"]);

		const files = stored();
		expect(files).toHaveLength(2);
		const old = new Date(Date.now() - 48 * 3600_000);
		for (const file of files) utimesSync(join(at, file), old, old);
		expect(await asSystem("shltr", () => kind.sweep())).toBe(0);
		await rows(`delete from ${type} where id = ?`, [await newest()]);
		expect(await asSystem("shltr", () => kind.sweep())).toBe(1);
		expect(stored()).toHaveLength(1);
	});
});
