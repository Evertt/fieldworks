/**
 * The defect photos' files never outlive their rows for long: a deleted unit's go in the daily sweep
 * once it can't come back (also with the module off, whose rows go just the same); removing a component deletes those of the defects that went
 * with it, and keeps those another defect still points to; and the daily sweep deletes the files
 * under `<tenant>/conditions/` that no photo points to and are older than a day, of its own tenant
 * only, also with the module off, and leaves the orders' photos alone. A deletion that can still be
 * undone keeps its files, whatever else goes meanwhile.
 */
import { existsSync, utimesSync } from "node:fs";
import { join } from "node:path";

import { afterAll, describe, expect, test, vi } from "vite-plus/test";

import { deleteEquipment } from "#lib/equipment/equipment.remote.ts";
import { sweepUnitDocuments } from "#lib/equipment/server/documents.ts";
import { sweepOrderPhotos } from "#lib/orders/server/photos.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { idInTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { equipment, order } from "#lib/server/db/schema.ts";
import { photoKey } from "#lib/server/files/keys.ts";
import * as photos from "#lib/server/files/photos.ts";
import { bucketStore, folderStore } from "#lib/server/files/store.ts";
import { runDaily } from "#lib/server/jobs/daily.ts";
import { defineOperation } from "#lib/server/undo/operation.ts";
import { captureRows, deleteOldDeletions, restoreRows } from "#lib/server/undo/rows.ts";
import { runOperation } from "#lib/server/undo/run.ts";
import { removeComponent, saveComponent } from "#modules/condition/components.remote.ts";
import { recordCondition } from "#modules/condition/condition.remote.ts";
import {
	componentPhotoFiles,
	conditionPhotoPrefix,
	sweepConditionPhotos,
} from "#modules/condition/server/photos.ts";
import { component } from "#modules/condition/server/schema.ts";
import { memoryBucket } from "#unit/lib/server/files/memory-bucket.ts";
import {
	as,
	asSystem,
	organizationId,
	rows,
	shltr,
	signedOut,
	submit,
	value,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";

const settings = await vi.hoisted(async () => {
	const [fs, os, path] = await Promise.all([
		import("node:fs"),
		import("node:os"),
		import("node:path"),
	]);
	return { photosFolder: fs.mkdtempSync(path.join(os.tmpdir(), "condition-photo-cleanup-")) };
});
vi.mock("#lib/server/files/settings.ts", () => ({ fileSettings: settings }));

afterAll(async () => {
	const { rmSync } = await import("node:fs");
	rmSync(settings.photosFolder, { recursive: true, force: true });
});

const [shltrId, northId] = [organizationId("shltr"), organizationId("north")];

const jpeg = (name = "veer.jpg") =>
	new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array<number>(16).fill(7)])], name, {
		type: "image/jpeg",
	});

const stored = (key: string) => existsSync(join(settings.photosFolder, key));

/** Makes the stored file `key` `hours` old. */
const age = (key: string, hours: number) => {
	const at = new Date(Date.now() - hours * 3600_000);
	utimesSync(join(settings.photosFolder, key), at, at);
};

/** A unit of SHLTR's that no order refers to, so it may be deleted; each call another. */
const taken: number[] = [];
async function spareUnit() {
	const [unit] = await rows<{ id: number; serial_number: string }>(
		`select id, serial_number from equipment e where organization_id = ?
		 and not exists (select 1 from order_unit u where u.equipment_id = e.id)
		 and id not in (select value from json_each(?))
		 order by id limit 1`,
		[shltrId, JSON.stringify(taken)],
	);
	taken.push(unit.id);
	return unit;
}

/** The stored keys of the photos of the defects `where` picks (on `p`, the photo). */
const photoKeys = async (where: string, values: (string | number)[]) =>
	(
		await rows<{ object_key: string }>(
			`select distinct object_key from condition_defect_photo p where ${where}`,
			values,
		)
	).map((row) => row.object_key);

/** Records a condition of `unit` in SHLTR's office with `defects`, each `[component id, photos]`. */
async function recordWith(unit: { serial_number: string }, defects: [string, File[]][]) {
	const answer = await as(shltr.member, () =>
		submit(recordCondition, {
			serialNumber: unit.serial_number,
			componentId: "",
			defects: defects.map(([componentId, photos], i) => ({
				componentId,
				description: `Gebrek ${i + 1}`,
				severity: "serious",
				extent: "10",
				intensity: "advanced",
				photos,
			})),
			advice: "",
		}),
	);
	expect(answer).toMatchObject({ status: 200 });
}

describe("deleting a unit", () => {
	test.each([
		["with the module on", (work: () => Promise<unknown>) => work()],
		[
			"with the module off",
			(work: () => Promise<unknown>) => withoutModule("shltr", "condition", work),
		],
	])(
		"leaves its defect photos' files while it can come back, then the sweep deletes them, %s",
		async (_, around) => {
			const unit = await spareUnit();
			await recordWith(unit, [["", [jpeg(), jpeg("tweede.jpg")]]]);
			const keys = await photoKeys("p.equipment_id = ?", [unit.id]);
			expect(keys).toHaveLength(2);
			for (const key of keys) expect(stored(key)).toBe(true);

			await around(async () => {
				const answer = await as(shltr.member, () =>
					submit(deleteEquipment, { id: String(unit.id) }),
				);
				expect(answer).toMatchObject({ status: 200, data: { location: "/equipment" } });
			});
			expect(
				await value(`select count(*) from condition_defect_photo where equipment_id = ?`, [
					unit.id,
				]),
			).toBe(0);
			for (const key of keys) age(key, 48);
			const sweep = () => sweepConditionPhotos({ now: Temporal.Now.instant() });
			await around(() => asSystem("shltr", sweep));
			for (const key of keys) expect(stored(key)).toBe(true);

			await rows(`delete from deletion where organization_id = ? and subject_id = ?`, [
				shltrId,
				unit.id,
			]);
			await around(() => asSystem("shltr", sweep));
			for (const key of keys) expect(stored(key)).toBe(false);
		},
	);
});

describe("removing a component", () => {
	test("deletes the files of its defects' photos, and keeps the unit's own", async () => {
		const unit = await spareUnit();
		const added = await as(shltr.member, () =>
			submit(saveComponent, {
				serialNumber: unit.serial_number,
				id: "",
				name: "Veerpakket",
				materialId: "",
				checkpointIds: [],
			}),
		);
		expect(added).toMatchObject({ status: 200 });
		const componentId = await value<number>(
			`select id from component where equipment_id = ? order by id desc limit 1`,
			[unit.id],
		);
		await recordWith(unit, [
			[String(componentId), [jpeg("veer.jpg")]],
			["", [jpeg("paneel.jpg")]],
		]);
		const onComponent = await photoKeys(
			"p.defect_id in (select id from condition_defect where component_id = ?)",
			[componentId],
		);
		const onUnit = await photoKeys(
			"p.equipment_id = ? and p.defect_id in (select id from condition_defect where component_id is null)",
			[unit.id],
		);
		expect(onComponent).toHaveLength(1);
		expect(onUnit).toHaveLength(1);

		const answer = await as(shltr.member, () =>
			submit(removeComponent, { id: String(componentId) }),
		);
		expect(answer.status).toBe(200);
		expect(stored(onComponent[0])).toBe(false);
		expect(stored(onUnit[0])).toBe(true);
		expect(await photoKeys("p.equipment_id = ?", [unit.id])).toEqual(onUnit);
	});
});

describe("the sweep", () => {
	test("deletes the tenant's day-old defect photo files no row points to, not the orders'", async () => {
		const store = folderStore(settings.photosFolder);
		const unit = await spareUnit();
		await recordWith(unit, [["", [jpeg()]]]);
		const [kept] = await photoKeys("p.equipment_id = ?", [unit.id]);
		const orphan = `${conditionPhotoPrefix(shltrId)}${crypto.randomUUID()}.jpg`;
		const young = `${conditionPhotoPrefix(shltrId)}${crypto.randomUUID()}.jpg`;
		const northOrphan = `${conditionPhotoPrefix(northId)}${crypto.randomUUID()}.jpg`;
		const orderPhoto = photoKey(shltrId, "jpg");
		for (const key of [orphan, young, northOrphan, orderPhoto]) {
			await store.put(key, new Uint8Array([1]), "image/jpeg");
		}
		for (const [key, hours] of [
			[kept, 48],
			[orphan, 25],
			[young, 23],
			[northOrphan, 48],
			[orderPhoto, 48],
		] as const) {
			age(key, hours);
		}

		const now = Temporal.Now.instant();
		expect(await asSystem("shltr", () => sweepConditionPhotos({ now }))).toEqual({
			"condition.photos_swept": 1,
		});
		expect(stored(orphan)).toBe(false);
		// Pointed to, too young (a form may still be recording it), another tenant's, an order's.
		for (const key of [kept, young, northOrphan, orderPhoto]) expect(stored(key)).toBe(true);
		// Nothing left to do.
		expect(await asSystem("shltr", () => sweepConditionPhotos({ now }))).toEqual({});
	});

	test("the daily run sweeps them, also with the module off, and says how many", async () => {
		const store = folderStore(settings.photosFolder);
		const orphan = `${conditionPhotoPrefix(shltrId)}${crypto.randomUUID()}.jpg`;
		await store.put(orphan, new Uint8Array([1]), "image/jpeg");
		age(orphan, 30);
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		const results = await withoutModule("shltr", "condition", () => signedOut(() => runDaily()));
		error.mockRestore();
		const shltrRun = results.find((result) => result.organization.id === shltrId);
		expect(shltrRun?.report).toMatchObject({ "condition.photos_swept": 1 });
		expect(stored(orphan)).toBe(false);
	});
});

describe("a deletion that can be undone", () => {
	/** Deletes an order or a unit, keeping its rows. */
	const keep = async (table: typeof order | typeof equipment, id: number) => {
		const type = table === order ? "order" : "equipment";
		const operation = defineOperation<{ id: number }, null>({
			name: `test.${type}`,
			async apply(tx) {
				const subject = { type, id, label: String(id) } as const;
				const kept = await captureRows(tx, table, id);
				await tx.delete(table).where(idInTenant(table, id));
				await recordActivity(tx, { action: "deleted", subject });
				return { subject, rows: kept, state: null, undoable: true };
			},
			undo: (tx, { rows: kept }) => restoreRows(tx, kept),
		});
		return (await runOperation(operation, { id })).undo!.token;
	};

	/** Gives `unit` a component with a defect whose photo is the file `key`. */
	async function componentWithPhoto(unit: number, key: string) {
		const id = await value<number>(
			`insert into component (organization_id, equipment_id, number, name, position)
			 values (?, ?, ?, 'Veerpakket', 0) returning id`,
			[shltrId, unit, `kept-${unit}`],
		);
		const condition = await value<number>(
			`insert into unit_condition
			 (organization_id, equipment_id, component_id, score, source, recorded_at)
			 values (?, ?, ?, 1, 'manual', 123) returning id`,
			[shltrId, unit, id],
		);
		const defect = await value<number>(
			`insert into condition_defect (organization_id, condition_id, component_id, description,
			 severity, extent, intensity, score, position)
			 values (?, ?, ?, 'Gebrek', 'low', 1, 'low', 1, 0) returning id`,
			[shltrId, condition, id],
		);
		await rows(
			`insert into condition_defect_photo
			 (organization_id, equipment_id, defect_id, object_key, content_type, size, position)
			 values (?, ?, ?, ?, 'image/png', 1, 0)`,
			[shltrId, unit, defect, key],
		);
		return id;
	}

	test("keeps its files through every sweep, also one a removed component shared", () =>
		as(shltr.owner, async () => {
			const [unit, other] = [await spareUnit(), await spareUnit()];
			const shared = `${conditionPhotoPrefix(shltrId)}shared.png`;
			const document = `${shltrId}/equipment/unit.pdf`;
			const orderPhoto = `${shltrId}/orders/photo.png`;
			await componentWithPhoto(unit.id, shared);
			const removed = await componentWithPhoto(other.id, shared);
			await rows(
				`insert into equipment_document
				 (organization_id, equipment_id, title, kind, object_key, content_type, size, filename)
				 values (?, ?, 'Test', 'manual', ?, 'application/pdf', 1, 'unit.pdf')`,
				[shltrId, unit.id, document],
			);
			const work = await value<number>(
				`insert into "order"
				 (organization_id, number, customer_id, type, status, priority, description)
				 select organization_id, 'ORD-2026-80000', id, 'repair', 'quote', 'normal', 'Test'
				 from customer where organization_id = ? limit 1 returning id`,
				[shltrId],
			);
			await rows(
				`insert into order_photo
				 (organization_id, order_id, position, object_key, content_type, size)
				 values (?, ?, 0, ?, 'image/png', 1)`,
				[shltrId, work, orderPhoto],
			);

			const { bucket, objects } = memoryBucket();
			const store = bucketStore(bucket);
			const files = [shared, document, orderPhoto];
			for (const file of files) {
				objects.set(file, { value: new Uint8Array(1), uploaded: new Date(0) });
			}
			const now = Temporal.Now.instant();
			const sweep = async () => {
				await sweepConditionPhotos({ now }, store);
				await sweepOrderPhotos(now, store);
				await sweepUnitDocuments(now, store);
			};
			const spy = vi.spyOn(photos, "photoStore").mockReturnValue(store);
			try {
				const tokens = [await keep(order, work), await keep(equipment, unit.id)];
				const discard = await db.transaction(async (tx) => {
					const cleanup = await componentPhotoFiles(tx, removed);
					await tx.delete(component).where(idInTenant(component, removed));
					return cleanup;
				});
				await discard();
				expect(objects.has(shared)).toBe(true);
				await sweep();
				expect([...objects.keys()].sort()).toEqual(files.sort());

				for (const token of tokens) await rows(`delete from undo_step where token = ?`, [token]);
				const later = now.add({ hours: 31 * 24 });
				expect(await db.transaction((tx) => deleteOldDeletions(tx, later))).toBe(2);
				await sweep();
				expect(objects.size).toBe(0);
			} finally {
				spy.mockRestore();
			}
		}));
});
