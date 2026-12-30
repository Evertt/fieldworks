/**
 * The check on save: an edit form posts the version of its record that it was filled from (its
 * newest log entry), and its save is refused once someone changed the record since, or you did in
 * another tab. On an order also a change to a part of it (a line) counts, but not a note or a
 * photo; on a customer, an engineer and a unit only their own fields do. The forms themselves are
 * `src/tests/e2e/orders.live.test.ts`'s; that an order's lines are read apart from it, materials'
 * `orders.spec.ts`'s.
 */
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vite-plus/test";

import { getCustomer, updateCustomer } from "#lib/customers/customers.remote.ts";
import { addCustomerSite } from "#lib/customers/detail/sites.remote.ts";
import { getEngineer, setEngineerActive, updateEngineer } from "#lib/engineers/engineers.remote.ts";
import { addDocument } from "#lib/equipment/documents/documents.remote.ts";
import { getEquipment, updateEquipment } from "#lib/equipment/equipment.remote.ts";
import { bulkSetEquipmentStatus } from "#lib/equipment/list/equipment-list.remote.ts";
import { failedFormPart } from "#lib/extensions/form-part-key.ts";
import { setOrderColleagues } from "#lib/orders/detail/colleagues.remote.ts";
import { setOrderStatus } from "#lib/orders/order-status.remote.ts";
import { getOrder, updateOrder } from "#lib/orders/order.remote.ts";
import { addPhotos } from "#lib/orders/photos.remote.ts";
import type { ActivityRecord } from "#lib/server/activity/index.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { refuseIfChanged, versionsOf } from "#lib/server/activity/version.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { organizationModule } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";
import { addNote, logHours } from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import { undo } from "#routes/office/undo.remote.ts";
import { editForm, snapshot } from "#unit/lib/orders/server/order-form.test-support.ts";
import {
	as,
	data,
	call,
	north,
	organizationId,
	rows,
	south,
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
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "version-files-"));
	return { photosFolder: folder, documentsFolder: folder };
});
vi.mock("#lib/server/files/settings.ts", () => ({ fileSettings: settings }));

/** What happens right before and right after a query reads its records' versions. */
const during = vi.hoisted(() => ({
	before: undefined as (() => Promise<unknown>) | undefined,
	after: undefined as (() => Promise<unknown>) | undefined,
	/** What happens between a save's request and its transaction. */
	saving: undefined as ((tx: Transaction) => Promise<unknown>) | undefined,
}));
vi.mock("#lib/server/activity/version.ts", async (original) => {
	const real = await original<typeof import("#lib/server/activity/version.ts")>();
	return {
		...real,
		refuseIfChanged: async (...args: Parameters<typeof real.refuseIfChanged>) => {
			const { saving } = during;
			during.saving = undefined;
			await saving?.(args[0]);
			return real.refuseIfChanged(...args);
		},
		versionsOf: async (...args: Parameters<typeof real.versionsOf>) => {
			const { before, after } = during;
			during.before = during.after = undefined;
			await before?.();
			const versions = await real.versionsOf(...args);
			await after?.();
			return versions;
		},
	};
});

const [northId, southId] = [organizationId("north"), organizationId("south")];
/** Two of North's planners: the one with the form open, and the one who changes the record. */
const [mine, theirs] = [north.member, north.admin];

const messages = (answer: { issues?: { message: string }[] }) =>
	answer.issues?.map((issue) => issue.message) ?? [];

/** A save that was refused because of the version, saying `text`. */
const refusedWith = (...text: string[]) => ({
	status: 400,
	issues: [
		{
			name: "version",
			message: expect.stringMatching(new RegExp(text.join(".*"))),
		},
	],
});

const nameOf = (email: string) => value<string>(`select name from user where email = ?`, [email]);

/** The orders the tests used, so each has one nobody else changed. */
const used: number[] = [];

/** One of North's orders to change, for which `where` holds, with at least one unit. */
async function freshOrder(where = "o.status = 'scheduled'") {
	const [found] = await rows<{ id: number; number: string }>(
		`select o.id, o.number from "order" o where o.organization_id = ? and ${where}
		 and not exists (select 1 from order_request r where r.order_id = o.id)
		 and o.id not in (${used.join(",") || "0"}) order by o.id desc limit 1`,
		[northId],
	);
	expect(found, `an order where ${where}`).toBeDefined();
	used.push(found.id);
	return found;
}

/** Gives an order one line: `quantity` metres of a material that costs `price` cents. */
async function withMetres(order: { id: number }, quantity: number, price: number) {
	const material = await value<number>(
		`select id from material where organization_id = ? and unit = 'm' and stock > 5 limit 1`,
		[northId],
	);
	await value(`delete from order_line where order_id = ?`, [order.id]);
	await value(
		`insert into order_line (organization_id, order_id, material_id, quantity, unit_price)
		 values (?, ?, ?, ?, ?)`,
		[northId, order.id, material, quantity, price],
	);
	return String(material);
}

const linesOf = (id: number) =>
	rows<{ material: number; quantity: number }>(
		`select material_id as material, quantity from order_line where order_id = ? order by id`,
		[id],
	);
const withLines = (lines: { materialId: string; quantity: number }[]) => ({
	modules: { materials: { lines } },
});

beforeEach(() => {
	during.before = during.after = during.saving = undefined;
});

describe("an order's form", () => {
	test("saves the version it was filled from, and not once more after that", async () => {
		const order = await freshOrder();
		const form = await editForm(mine, order.number, { description: "First" });
		expect(await as(mine, () => submit(updateOrder, form))).toMatchObject({ status: 303 });
		const before = await snapshot(order.id);
		// Your own change, e.g. in another tab.
		const again = await as(mine, () => submit(updateOrder, { ...form, description: "Second" }));
		expect(again).toMatchObject(refusedWith("You changed this in another tab", "description"));
		expect(await snapshot(order.id)).toEqual(before);
	});

	test("is refused after another planner's change of its status, naming them and it", async () => {
		const order = await freshOrder();
		const form = await editForm(mine, order.number, { description: "Typed" });
		const changed = await as(theirs, () =>
			call(setOrderStatus, { id: order.id, status: "cancelled" }),
		);
		expect(changed.status).toBe(200);
		const before = await snapshot(order.id);

		const answer = await as(mine, () => submit(updateOrder, form));
		expect(answer).toMatchObject(
			refusedWith(`Changed by ${await nameOf(theirs.email)} since`, "status"),
		);
		expect(await snapshot(order.id)).toEqual(before);
		// The version doesn't move because of the refusal.
		expect(await as(mine, () => submit(updateOrder, form))).toMatchObject({ status: 400 });
		expect(await snapshot(order.id)).toEqual(before);

		const dutch = await as(mine, () => submit(updateOrder, form), { locale: "nl" });
		expect(messages(dutch)).toEqual([expect.stringMatching(/^Gewijzigd door .* sinds .*status/)]);
	});

	test("is refused after a change of its lines, naming the part", async () => {
		const order = await freshOrder();
		const material = await withMetres(order, 1, 101);
		const form = await editForm(mine, order.number);
		const others = await editForm(
			theirs,
			order.number,
			withLines([{ materialId: material, quantity: 2 }]),
		);
		expect(await as(theirs, () => submit(updateOrder, others))).toMatchObject({ status: 303 });
		const before = await snapshot(order.id);
		expect(await as(mine, () => submit(updateOrder, form))).toMatchObject(
			refusedWith("Changed by", "order line"),
		);
		expect(await snapshot(order.id)).toEqual(before);
	});

	test("is refused after a line was split, or the lines put in another order", async () => {
		const order = await freshOrder();
		const material = await withMetres(order, 1, 101);
		const amount = async () => (await as(mine, () => data(getOrder, order.number))).totals.total;
		const whole = await amount();
		let form = await editForm(mine, order.number);
		const half = { materialId: material, quantity: 0.5 };
		const split = await editForm(theirs, order.number, withLines([half, half]));
		expect(await as(theirs, () => submit(updateOrder, split))).toMatchObject({ status: 303 });
		expect(await amount()).toBe(whole + 1);
		expect(await as(mine, () => submit(updateOrder, form))).toMatchObject(
			refusedWith("Changed by", "order line"),
		);
		expect(await linesOf(order.id)).toHaveLength(2);

		const uneven = [
			{ materialId: material, quantity: 0.4 },
			{ materialId: material, quantity: 0.6 },
		];
		const first = await editForm(theirs, order.number, withLines(uneven));
		expect(await as(theirs, () => submit(updateOrder, first))).toMatchObject({ status: 303 });
		form = await editForm(mine, order.number);
		const turned = await editForm(theirs, order.number, withLines(uneven.toReversed()));
		expect(await as(theirs, () => submit(updateOrder, turned))).toMatchObject({ status: 303 });
		expect(await as(mine, () => submit(updateOrder, form))).toMatchObject({ status: 400 });
		expect((await linesOf(order.id)).map((line) => line.quantity)).toEqual([0.6, 0.4]);
	});

	test("counts a change of a part they may not see, without naming it or who made it", async () => {
		const order = await freshOrder();
		const { version } = await editForm(mine, order.number);
		const subject = { type: "order", id: order.id, label: order.number } as const;
		await logged({
			action: "updated",
			subject: { type: "order_line", id: 1, label: "Spring" },
			parent: subject,
			before: { quantity: 1 },
			after: { quantity: 2 },
		});
		const save = () =>
			as(mine, () =>
				submit(setOrderColleagues, { id: String(order.id), version, engineerIds: [] }),
			);
		expect(await save()).toMatchObject(refusedWith("Changed by", "order line"));

		await withoutModule("north", "materials", async () => {
			const hidden = await save();
			expect(hidden).toMatchObject(refusedWith("^This has changed since you opened it"));

			// A change they do see comes after it: that one is named, alone.
			await logged({
				action: "updated",
				subject,
				before: { priority: "normal" },
				after: { priority: "urgent" },
			});
			const seen = await save();
			expect(seen).toMatchObject(
				refusedWith(`Changed by ${await nameOf(theirs.email)} since`, "priority"),
			);
			expect(messages(seen)[0]).not.toContain("line");
		});
	});

	test("tells an engineer that it changed, not who in the office did it", async () => {
		const [order] = await rows<{ id: number; number: string }>(
			`select o.id, o.number from "order" o join engineer e on e.id = o.engineer_id
			 join user u on u.id = e.user_id where u.email = ? and o.organization_id = ? limit 1`,
			[north.engineer.email, northId],
		);
		await logged({
			action: "updated",
			subject: { type: "order", id: order.id, label: order.number },
			before: { priority: "normal" },
			after: { priority: "urgent" },
		});
		const refusal = as(north.engineer, () =>
			db.transaction((tx) => refuseIfChanged(tx, { type: "order", id: order.id }, 0)),
		);
		await expect(refusal).rejects.toThrow(/^This has changed since you opened it/);
	});

	test("isn't refused for an engineer's note or an added photo, but is for their hours", async () => {
		const engineer = await value<number>(
			`select e.id from engineer e join user u on u.id = e.user_id where u.email = ?
			 and e.organization_id = ?`,
			[north.engineer.email, northId],
		);
		const order = await freshOrder(`o.status = 'in_progress' and o.engineer_id = ${engineer}`);
		const id = String(order.id);
		let form = await editForm(mine, order.number, { description: "With a note" });
		expect(
			await as(north.engineer, () => submit(addNote, { id, text: "The door sticks" })),
		).toMatchObject({ status: 200 });
		const photo = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 7, 7, 7, 7])], "door.jpg", {
			type: "image/jpeg",
		});
		expect(await as(theirs, () => submit(addPhotos, { id, photos: [photo] }))).toMatchObject({
			status: 200,
		});
		expect(await value(`select count(*) from order_photo where order_id = ?`, [order.id])).toBe(1);
		expect(await as(mine, () => submit(updateOrder, form))).toMatchObject({ status: 303 });

		form = await editForm(mine, order.number);
		const hours = form.laborHours + 1;
		expect(
			await as(north.engineer, () => submit(logHours, { id, laborHours: hours })),
		).toMatchObject({ status: 200 });
		expect(await as(mine, () => submit(updateOrder, form))).toMatchObject(
			refusedWith(`Changed by ${await nameOf(north.engineer.email)}`),
		);
		expect(await value(`select labor_hours from "order" where id = ?`, [order.id])).toBe(hours);
	});

	test("is refused with a version it never had", async () => {
		const order = await freshOrder();
		const before = await snapshot(order.id);
		const form = await editForm(mine, order.number, { version: "999999999", description: "No" });
		expect(await as(mine, () => submit(updateOrder, form))).toMatchObject(
			refusedWith("changed since you opened it"),
		);
		expect(await snapshot(order.id)).toEqual(before);
	});

	test("a crashed part refuses the save without blaming a module switch", async () => {
		const order = await freshOrder();
		await withMetres(order, 1, 101);
		const before = await snapshot(order.id);
		const { modules: _, ...form } = await editForm(mine, order.number, {
			description: "Not saved",
		});
		form.parts = form.parts.map((key) => (key === "materials" ? failedFormPart : key));
		expect(await as(mine, () => submit(updateOrder, form))).toMatchObject(
			refusedWith("Part of the form couldn't load"),
		);
		expect(await snapshot(order.id)).toEqual(before);
	});

	test("is refused once materials was switched on or off, and keeps the lines and stock", async () => {
		const order = await freshOrder();
		await withMetres(order, 1, 101);
		const stored = async () => [
			await snapshot(order.id),
			await rows(`select id, stock from material where organization_id = ?`, [northId]),
		];
		const before = await stored();

		const shown = await editForm(mine, order.number, { description: "Shown with materials" });
		const { modules: _, ...hidden } = await withoutModule("north", "materials", () =>
			editForm(mine, order.number, { description: "Shown without" }),
		);
		expect(hidden.parts).not.toContain("materials");
		expect(shown.parts).toContain("materials");

		// Switched on since: the form has no lines, which isn't that they were taken off.
		expect(await as(mine, () => submit(updateOrder, hidden))).toMatchObject(
			refusedWith("module was switched on or off"),
		);
		await withoutModule("north", "materials", async () => {
			expect(await as(mine, () => submit(updateOrder, shown))).toMatchObject(
				refusedWith("module was switched on or off"),
			);
		});
		expect(await stored()).toEqual(before);

		// Taken off on purpose: a form without lines posts nothing for them, but says it showed them.
		const { modules: _lines, ...emptied } = shown;
		expect(await as(mine, () => submit(updateOrder, emptied))).toMatchObject({ status: 303 });
		expect(await linesOf(order.id)).toEqual([]);
	});

	test("is refused once materials was switched on or off between its request and its save", async () => {
		const order = await freshOrder();
		await withMetres(order, 1, 101);
		const before = await snapshot(order.id);
		const materials = and(
			eq(organizationModule.organizationId, northId),
			eq(organizationModule.moduleId, "materials"),
		);

		const shown = await editForm(mine, order.number, { status: "cancelled" });
		during.saving = (tx) => tx.delete(organizationModule).where(materials);
		expect(await as(mine, () => submit(updateOrder, shown))).toMatchObject(
			refusedWith("module was switched on or off"),
		);
		expect(during.saving).toBeUndefined();

		const [row] = await db.select().from(organizationModule).where(materials);
		await withoutModule("north", "materials", async () => {
			const { modules: _, ...hidden } = await editForm(mine, order.number, {
				status: "cancelled",
			});
			during.saving = (tx) => tx.insert(organizationModule).values(row);
			expect(await as(mine, () => submit(updateOrder, hidden))).toMatchObject(
				refusedWith("module was switched on or off"),
			);
			expect(during.saving).toBeUndefined();
		});
		expect(await snapshot(order.id)).toEqual(before);
	});

	test("doesn't overwrite a change made while the order was read", async () => {
		for (const moment of ["before", "after"] as const) {
			const order = await freshOrder();
			const material = await withMetres(order, 1, 101);
			const changed = await editForm(theirs, order.number, {
				description: "Theirs",
				equipmentIds: [],
				...withLines([{ materialId: material, quantity: 2 }]),
			});
			during[moment] = () => as(theirs, () => submit(updateOrder, changed));
			const form = await editForm(mine, order.number);
			expect(during[moment], `the query reads its version (${moment})`).toBeUndefined();
			const answer = await as(mine, () => submit(updateOrder, { ...form, priority: "urgent" }));
			// Either the form showed it, or its save is refused.
			if (answer.status === 303) {
				expect(form).toMatchObject({
					description: "Theirs",
					equipmentIds: [],
					...withLines([{ materialId: material, quantity: 2 }]),
				});
			} else {
				expect(answer).toMatchObject(refusedWith("Changed by"));
			}
			expect(await value(`select description from "order" where id = ?`, [order.id])).toBe(
				"Theirs",
			);
			expect(await linesOf(order.id)).toEqual([{ material: Number(material), quantity: 2 }]);
		}
	});
});

/** A customer's edit form as the page fills it. */
async function customerForm(code: string, changes: Record<string, unknown> = {}) {
	const { customer: found } = await as(mine, () => data(getCustomer, code));
	const { id, version, name, segment, contactName, email, phone, city, country } = found;
	const fields = { name, segment, contactName, email, phone, city, country };
	return { id: String(id), version: String(version), ...fields, ...changes };
}

async function engineerForm(id: number, changes: Record<string, unknown> = {}) {
	const { engineer: found } = await as(mine, () => data(getEngineer, String(id)));
	const { version, name, email, phone, specialty, region, active } = found;
	return {
		id: String(id),
		version: String(version),
		name,
		email,
		phone,
		specialty,
		region,
		active,
		hourlyRate: found.hourlyRate / 100,
		hiredAt: found.hiredAt.toString(),
		...changes,
	};
}

async function unitForm(serial: string, changes: Record<string, unknown> = {}) {
	const { unit: found } = await as(mine, () => data(getEquipment, serial));
	const { id, version, serialNumber, manufacturer, model, status } = found;
	return {
		id: String(id),
		version: String(version),
		serialNumber,
		manufacturer,
		model,
		status,
		name: found.name ?? "",
		categoryId: String(found.categoryId),
		customerId: String(found.customerId),
		siteId: String(found.siteId),
		locationId: found.locationId ? String(found.locationId) : "",
		installedAt: found.installedAt.toString(),
		warrantyUntil: found.warrantyUntil.toString(),
		...changes,
	};
}

/** Logs an entry as `theirs`, as a module or another page of the app would. */
const logged = (record: ActivityRecord) =>
	as(theirs, () => db.transaction((tx) => recordActivity(tx, record)));

describe("a customer's form", () => {
	const stored = () =>
		rows(`select * from customer where code = 'CUST-0003' and organization_id = ?`, [northId]);

	test("is refused after another's change, and not after a new site", async () => {
		const form = await customerForm("CUST-0003", { phone: "+31 20 000 0001" });
		const site = await as(theirs, () =>
			submit(addCustomerSite, {
				customerId: form.id,
				name: "Second site",
				address: "Kade 1",
				postalCode: "1011 AB",
				city: "Amsterdam",
				country: form.country as string,
				contactName: "",
				contactPhone: "",
				contactEmail: "",
				contactChannel: "",
				preferredDay: "",
				slotStart: "",
				slotEnd: "",
				priority: "normal",
				accessNotes: "",
			}),
		);
		expect(site).toMatchObject({ status: 200 });
		expect(await as(mine, () => submit(updateCustomer, form))).toMatchObject({ status: 303 });

		const typed = await customerForm("CUST-0003", { phone: "+31 20 000 0002" });
		const others = await customerForm("CUST-0003", { city: "Haarlem" });
		expect(await as(theirs, () => submit(updateCustomer, others))).toMatchObject({ status: 303 });
		const before = await stored();
		expect(await as(mine, () => submit(updateCustomer, typed))).toMatchObject(
			refusedWith("Changed by", "city"),
		);
		expect(await stored()).toEqual(before);
	});
});

describe("an engineer's form", () => {
	test("is refused after another's change", async () => {
		const id = await value<number>(
			`select min(id) from engineer where organization_id = ? and active = 1`,
			[northId],
		);
		const form = await engineerForm(id, { phone: "+31 20 000 0003" });
		expect(await as(theirs, () => call(setEngineerActive, { id, active: false }))).toMatchObject({
			status: 200,
		});
		const stored = () => rows(`select * from engineer where id = ?`, [id]);
		const before = await stored();
		expect(await as(mine, () => submit(updateEngineer, form))).toMatchObject(
			refusedWith("Changed by", "active"),
		);
		expect(await stored()).toEqual(before);
		const latest = await engineerForm(id, { phone: "+31 20 000 0003" });
		expect(await as(mine, () => submit(updateEngineer, latest))).toMatchObject({ status: 303 });
	});
});

describe("a unit's form", () => {
	const units = () =>
		rows<{ id: number; serial: string }>(
			`select id, serial_number as serial from equipment where organization_id = ?
			 order by id limit 4`,
			[northId],
		);
	const stored = (id: number) => rows(`select * from equipment where id = ?`, [id]);

	test("is refused once its serial number is another unit's, which stays as it is", async () => {
		const [unit, other] = await units();
		const form = await unitForm(unit.serial, { model: "Typed" });
		for (const [serial, to] of [
			[unit.serial, "ZZ-VERSION-1"],
			[other.serial, unit.serial],
		]) {
			const changed = await unitForm(serial, { serialNumber: to });
			expect(await as(theirs, () => submit(updateEquipment, changed))).toMatchObject({
				status: 303,
			});
		}
		const before = [await stored(unit.id), await stored(other.id)];
		expect(await as(mine, () => submit(updateEquipment, form))).toMatchObject(
			refusedWith("Changed by", "serial"),
		);
		expect([await stored(unit.id), await stored(other.id)]).toEqual(before);
	});

	test("is refused after a change that was undone since: it was filled in between", async () => {
		const [, , , unit] = await units();
		const change = await as(theirs, () =>
			data(bulkSetEquipmentStatus, { target: { ids: [unit.id] }, status: "decommissioned" }),
		);
		const between = await unitForm(unit.serial, { model: "Typed" });
		expect(between.status).toBe("decommissioned");
		expect(await as(theirs, () => call(undo, { token: change.undo!.token }))).toMatchObject({
			status: 200,
			data: { done: 1 },
		});
		const before = await stored(unit.id);
		expect(await as(mine, () => submit(updateEquipment, between))).toMatchObject(
			refusedWith("Changed by", "status"),
		);
		expect(await stored(unit.id)).toEqual(before);
	});

	test("isn't refused after a document, a component or a defect of it", async () => {
		const [, , unit] = await units();
		const form = await unitForm(unit.serial, { model: "With parts" });
		const pdf = new File([new TextEncoder().encode("%PDF-1.7\n1 0 obj\n")], "manual.pdf", {
			type: "application/pdf",
		});
		expect(
			await as(theirs, () =>
				submit(addDocument, {
					unitId: String(unit.id),
					title: "Manual",
					kind: "manual",
					file: pdf,
				}),
			),
		).toMatchObject({ status: 200 });
		const parent = { type: "equipment", id: unit.id, label: unit.serial } as const;
		// A defect is recorded with the unit's condition.
		for (const type of ["component", "unitCondition"] as const) {
			await logged({ action: "created", subject: { type, id: 1, label: "Spring" }, parent });
		}
		expect(await as(mine, () => submit(updateEquipment, form))).toMatchObject({ status: 303 });
	});
});

describe("versionsOf() and refuseIfChanged()", () => {
	/** A customer of an organization that nobody changed yet. */
	const untouched = (organization: string) =>
		value<number>(
			`select id from customer c where organization_id = ? and not exists (select 1 from activity a
			 where a.subject_type = 'customer' and a.subject_id = cast(c.id as text)) limit 1`,
			[organization],
		);

	test("a record nobody logged is at 0, and so is another tenant's", async () => {
		const id = await untouched(southId);
		expect(await as(south.owner, () => versionsOf(db, "customer", [id]))).toEqual(
			new Map([[id, 0]]),
		);
		await as(south.owner, () =>
			db.transaction((tx) =>
				recordActivity(tx, {
					action: "created",
					subject: { type: "customer", id, label: "CUST-9999" },
				}),
			),
		);
		expect(await as(mine, () => versionsOf(db, "customer", [id]))).toEqual(new Map([[id, 0]]));
		const newest = await value<number>(
			`select max(id) from activity where organization_id = ? and subject_id = ?`,
			[southId, String(id)],
		);
		expect(await as(south.owner, () => versionsOf(db, "customer", [id]))).toEqual(
			new Map([[id, newest]]),
		);
		expect(await as(mine, () => versionsOf(db, "order", []))).toEqual(new Map());
	});

	test("names at most three of the fields, each once, and how many more", async () => {
		const id = await untouched(northId);
		const subject = { type: "customer", id, label: "CUST-9998" } as const;
		await logged({ action: "created", subject });
		const version = (await as(mine, () => versionsOf(db, "customer", [id]))).get(id)!;
		const before = { name: "a", city: "a", phone: "a", email: "a", country: "a" };
		await logged({ action: "updated", subject, before, after: { name: "b", city: "b" } });
		await logged({
			action: "updated",
			subject,
			before,
			after: { city: "c", phone: "c", email: "c", country: "c" },
		});
		const refusal = as(mine, () =>
			db.transaction((tx) => refuseIfChanged(tx, { type: "customer", id }, version)),
		);
		await expect(refusal).rejects.toThrow(Refused);
		await expect(refusal).rejects.toThrow(/: city, phone, email and 2 more\. Load/);
	});
});
