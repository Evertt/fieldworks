/**
 * "Recently deleted": putting a deleted record back within its month, or deleting it for good. What
 * refuses it and in which words, how records deleted apart find each other again in either order,
 * and who may. A module's own refusal is in its `removals.spec.ts`. The round trip of each kind is in `removals.spec.ts`, the orders', the units' and
 * the modules' own specs.
 */
import { and, eq } from "drizzle-orm";
import { beforeAll, expect, test, vi } from "vite-plus/test";

import { KEPT_FOR } from "#lib/activity/undo.ts";
import { removeCustomer } from "#lib/customers/server/customers.ts";
import { removeEngineer } from "#lib/engineers/server/engineers.ts";
import { removeCategory } from "#lib/equipment/server/categories.ts";
import { sweepUnitDocuments } from "#lib/equipment/server/documents.ts";
import { removeEquipment } from "#lib/equipment/server/equipment.ts";
import { removeOrder } from "#lib/orders/server/operations.ts";
import { subjectStates } from "#lib/server/activity/feed.ts";
import { inTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { deletion } from "#lib/server/db/schema.ts";
import { bucketStore } from "#lib/server/files/store.ts";
import { operations } from "#lib/server/undo/operations.ts";
import { eraseDeletion, restoreDeletion } from "#lib/server/undo/restore.ts";
import { deleteOldDeletions } from "#lib/server/undo/rows.ts";
import { undoToken } from "#lib/server/undo/undo.ts";
import { memoryBucket } from "#unit/lib/server/files/memory-bucket.ts";
import {
	as,
	north,
	organizationId,
	rows,
	south,
	value,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";
import { freezeNow } from "#unit/temporal-support.ts";

import { keptOf, tenantDump } from "./round-trip.test-support.ts";

const org = organizationId("north");
const gone = expect.objectContaining({ status: 404 });
let customer: number, site: number;
let made = 0;

beforeAll(async () => {
	const [found] = await rows<{ customer_id: number; site_id: number }>(
		"select customer_id, site_id from equipment where organization_id=? limit 1",
		[org],
	);
	({ customer_id: customer, site_id: site } = found);
});

const addUnit = (serial = `RESTORE-${++made}`) =>
	value<number>(
		`insert into equipment(organization_id,serial_number,model,manufacturer,category_id,status,customer_id,site_id,installed_at,warranty_until)
		 select organization_id,?,model,manufacturer,category_id,status,customer_id,site_id,installed_at,warranty_until from equipment where customer_id=? and site_id=? limit 1 returning id`,
		[serial, customer, site],
	);
const addOrder = (status = "quote") =>
	value<number>(
		`insert into "order"(organization_id,number,customer_id,type,status,priority,description) values(?,?,?,'repair',?,'normal','Test') returning id`,
		[org, `ORD-2026-7${String(++made).padStart(4, "0")}`, customer, status],
	);
const addMaterial = (name = `Restored ${++made}`, stock = 0) =>
	value<number>(
		"insert into material(organization_id,sku,name,unit,unit_price,stock) values(?,?,?,'pcs',100,?) returning id",
		[org, `RESTORE-${++made}`, name, stock],
	);
const addLine = (order: number, material: number, quantity = 1) =>
	rows(
		"insert into order_line(organization_id,order_id,material_id,quantity,unit_price) values(?,?,?,?,100)",
		[org, order, material, quantity],
	);
const addPlan = (unit: number, order: number | null) =>
	value<number>(
		"insert into maintenance_plan(organization_id,equipment_id,order_type,description,interval_months,next_due_on,anchor_day,last_order_id,last_order_organization_id) values(?,?,'repair','Test',6,'2027-01-01',1,?,?) returning id",
		[org, unit, order, order && org],
	);
const labelOf = (table: string, column: string, id: number) =>
	value<string>(`select ${column} from "${table}" where id=?`, [id]);

const owner = <T>(work: () => Promise<T>) => as(north.owner, work);
const restore = async (type: string, id: number, note?: string) =>
	restoreDeletion(await keptOf(type, id), operations(), { note });
const erase = async (type: string, id: number) => eraseDeletion(await keptOf(type, id));

test("a restore is logged with its note, and the record links again; its deletion is used up", () =>
	owner(async () => {
		const id = await addUnit();
		const label = await labelOf("equipment", "serial_number", id);
		const { undo } = await removeEquipment(id);
		const kept = await keptOf("equipment", id);
		const deleted = async () =>
			(await subjectStates(new Map([["equipment", new Set([String(id)])]]))).get(`equipment:${id}`)
				?.deleted;
		expect(await deleted()).toBe(true);
		expect(await restoreDeletion(kept, operations(), { note: "By mistake" })).toEqual({
			subject: { type: "equipment", id, label },
			leftOut: false,
		});
		expect(await deleted()).toBe(false);
		expect(
			await rows(
				"select action, note, undone_at is not null as undone from activity where organization_id=? and subject_type='equipment' and subject_id=? order by id",
				[org, String(id)],
			),
		).toEqual([
			{ action: "deleted", note: null, undone: 1 },
			{ action: "restored", note: "By mistake", undone: 0 },
		]);
		await expect(restoreDeletion(kept, operations())).rejects.toEqual(gone);
		await expect(undoToken(undo!.token, operations())).rejects.toThrow(m.common_undo_unavailable());
	}));

test("a record restores though its log entry is gone, something was logged since and a module went off", async () => {
	const id = await addUnit();
	const plan = await addPlan(id, null);
	await owner(() => removeEquipment(id));
	await rows("delete from activity where organization_id=? and subject_id=?", [org, String(id)]);
	await rows(
		"insert into activity(organization_id,user_name,action,subject_type,subject_id,subject_label) values(?,'','updated','equipment',?,'x')",
		[org, String(id)],
	);
	await withoutModule("north", "maintenance", () => owner(() => restore("equipment", id)));
	expect(await value("select equipment_id from maintenance_plan where id=?", [plan])).toBe(id);
});

test("erasing lets go of the rows for good, is logged, and leaves the record gone", () =>
	owner(async () => {
		const id = await addUnit();
		await removeEquipment(id);
		const kept = await keptOf("equipment", id);
		await eraseDeletion(kept, { note: "Asked by the customer" });
		expect(await rows("select 1 from deletion_row where deletion_id=?", [kept])).toEqual([]);
		expect(
			await rows(
				"select action, note from activity where subject_type='equipment' and subject_id=? order by id desc limit 1",
				[String(id)],
			),
		).toEqual([{ action: "erased", note: "Asked by the customer" }]);
		const states = await subjectStates(new Map([["equipment", new Set([String(id)])]]));
		expect(states.get(`equipment:${id}`)?.deleted).toBe(true);
		await expect(restoreDeletion(kept, operations())).rejects.toEqual(gone);
		await expect(eraseDeletion(kept)).rejects.toEqual(gone);
	}));

test("another tenant's, one of a module that's off and one they may not change are not found", async () => {
	const unit = await addUnit();
	const ofMaterial = await value<number>(
		"insert into deletion(organization_id,subject_type,subject_id,subject_label,entry_id,kept_until) values(?,'material',1,'PRT',0,unixepoch()+60) returning id",
		[org],
	);
	const category = await value<number>(
		"insert into equipment_category(organization_id,name,position) values(?,'Restore',99) returning id",
		[org],
	);
	const [ofUnit, ofCategory] = await owner(async () => {
		await removeEquipment(unit);
		await removeCategory(category);
		return [await keptOf("equipment", unit), await keptOf("equipment_category", category)];
	});
	const refused = async (id: number) => {
		await expect(restoreDeletion(id, operations())).rejects.toEqual(gone);
		await expect(eraseDeletion(id)).rejects.toEqual(gone);
		expect(await rows("select 1 from deletion where id=?", [id])).toHaveLength(1);
	};
	await as(south.owner, () => refused(ofUnit));
	await as(north.member, () => refused(ofCategory));
	await withoutModule("north", "materials", () => owner(() => refused(ofMaterial)));
	expect(await owner(() => eraseDeletion(ofMaterial))).toMatchObject({ label: "PRT" });
});

test("a deletion restores until its 30 days are over, then it's swept", async ({
	onTestFinished,
}) => {
	onTestFinished(() => {
		vi.restoreAllMocks();
	});
	expect(KEPT_FOR).toEqual({ hours: 720 });
	const ids = [await addUnit(), await addUnit()];
	await owner(async () => {
		for (const id of ids) await removeEquipment(id);
		const [first, last] = [await keptOf("equipment", ids[0]), await keptOf("equipment", ids[1])];
		const now = Temporal.Now.instant();
		freezeNow(now.add({ hours: 719 }));
		await restoreDeletion(first, operations());
		freezeNow(now.add({ hours: 720 }));
		await expect(restoreDeletion(last, operations())).rejects.toEqual(gone);
		await expect(eraseDeletion(last)).rejects.toEqual(gone);
		await rows("delete from undo_step where deletion_id=?", [last]);
		await db.transaction((tx) => deleteOldDeletions(tx, Temporal.Now.instant()));
		expect(await rows("select 1 from deletion where id=?", [last])).toEqual([]);
	});
});

/** Refuses with `message`, and changes nothing: the record stays kept. */
async function refused(type: string, id: number, message: string) {
	const before = await tenantDump(org);
	await expect(restore(type, id)).rejects.toThrow(message);
	expect(await tenantDump(org)).toEqual(before);
	expect(await keptOf(type, id)).toBeTruthy();
}

test("a serial number in use again refuses", () =>
	owner(async () => {
		const id = await addUnit("TAKEN");
		await removeEquipment(id);
		await addUnit("TAKEN");
		await refused("equipment", id, m.common_restore_in_use({ label: "TAKEN" }));
	}));

test("what a record belongs to has to be restored first, by name; erased, it can't come back", () =>
	owner(async () => {
		const owned = await value<number>(
			"insert into customer(organization_id,code,name,contact_name,email,phone,city,country,segment) values(?,'RESTORE','Restore','Jo','jo@example.com','1','Ede','NL','industrial') returning id",
			[org],
		);
		const order = await addOrder();
		await rows('update "order" set customer_id=? where id=?', [owned, order]);
		const label = await labelOf("order", "number", order);
		await removeOrder(order);
		await removeCustomer(owned);
		await refused(
			"order",
			order,
			m.common_restore_first({
				subject: `${m.activity_subject_customer()} RESTORE`,
				label,
			}),
		);
		await restore("customer", owned);
		await restore("order", order);
		await removeOrder(order);
		await removeCustomer(owned);
		await erase("customer", owned);
		await refused("order", order, m.common_restore_gone({ label }));
	}));

test("a row that no longer fits its table refuses", () =>
	owner(async () => {
		const id = await addUnit();
		const label = await labelOf("equipment", "serial_number", id);
		await removeEquipment(id);
		await rows(
			`update deletion_row set "values"=json_set("values",'$.obsolete',1) where deletion_id=?`,
			[await keptOf("equipment", id)],
		);
		await refused("equipment", id, m.common_restore_changed({ label }));
	}));

test("a row its table's CHECK refuses by now refuses", () =>
	owner(async () => {
		const id = await addUnit();
		const label = await labelOf("equipment", "serial_number", id);
		const plan = await addPlan(id, null);
		await removeEquipment(id);
		await rows(
			`update deletion_row set "values"=json_set("values",'$.last_order_id',null,'$.last_order_organization_id','other') where deletion_id=? and table_name='maintenance_plan' and json_extract("values",'$.id')=?`,
			[await keptOf("equipment", id), plan],
		);
		await refused("equipment", id, m.common_restore_changed({ label }));
	}));

test("an order takes its stock at today's level, or refuses", () =>
	owner(async () => {
		const material = await addMaterial("Restored lamp", 3);
		await rows(
			"insert into stock_movement(organization_id,material_id,quantity,kind) values(?,?,3,'receipt')",
			[org, material],
		);
		const order = await addOrder("scheduled");
		await addLine(order, material, 2);
		await removeOrder(order);
		const stock = (to: number) => rows("update material set stock=? where id=?", [to, material]);
		await stock(1);
		await refused("order", order, "Restored lamp");
		await stock(5);
		await restore("order", order);
		expect(await value("select stock from material where id=?", [material])).toBe(3);
	}));

test("a link to an account that's gone comes back empty", () =>
	owner(async () => {
		const order = await addOrder();
		await rows(
			"insert into user(id,name,email,email_verified,created_at,updated_at) values('gone','Gone','gone@example.com',1,0,0)",
		);
		const note = await value<number>(
			"insert into order_note(organization_id,order_id,text,user_id) values(?,?,'Hello','gone') returning id",
			[org, order],
		);
		await removeOrder(order);
		await rows("delete from user where id='gone'");
		await restore("order", order);
		expect(await rows("select text, user_id from order_note where id=?", [note])).toEqual([
			{ text: "Hello", user_id: null },
		]);
	}));

test("a customer comes back without the contact whose account is gone, but Undo refuses that", () =>
	owner(async () => {
		const addCustomer = (code: string) =>
			value<number>(
				"insert into customer(organization_id,code,name,contact_name,email,phone,city,country,segment) values(?,?,'Portal','Jo','jo@example.com','1','Ede','NL','industrial') returning id",
				[org, code],
			);
		const [owned, elsewhere] = [await addCustomer("PORTAL"), await addCustomer("ELSEWHERE")];
		const place = await value<number>(
			"insert into customer_site(organization_id,customer_id,name,address,city,country) values(?,?,'Hall','Road 1','Ede','NL') returning id",
			[org, owned],
		);
		const contacts: number[] = [];
		for (const name of ["left", "stays"]) {
			await rows(
				"insert into user(id,name,email,email_verified,created_at,updated_at) values(?,?,?,1,0,0)",
				[name, name, `${name}@example.com`],
			);
			const contact = await value<number>(
				"insert into portal_contact(organization_id,customer_id,email,user_id,all_sites) values(?,?,?,?,0) returning id",
				[org, owned, `${name}@example.com`, name],
			);
			await rows(
				"insert into portal_contact_site(organization_id,contact_id,customer_id,site_id) values(?,?,?,?)",
				[org, contact, owned, place],
			);
			contacts.push(contact);
		}
		const { undo } = await removeCustomer(owned);
		await rows("delete from user where id='left'");
		await rows(
			"insert into portal_contact(organization_id,customer_id,email) values(?,?,'left@example.com')",
			[org, elsewhere],
		);
		const before = await tenantDump(org);
		await expect(undoToken(undo!.token, operations())).rejects.toThrow(
			m.common_undo_no_room({ label: "PORTAL" }),
		);
		expect(await tenantDump(org)).toEqual(before);
		expect(await restore("customer", owned)).toMatchObject({
			subject: { id: owned },
			leftOut: true,
		});
		expect(await rows("select id from portal_contact where customer_id=?", [owned])).toEqual([
			{ id: contacts[1] },
		]);
		expect(
			await rows("select contact_id from portal_contact_site where site_id=?", [place]),
		).toEqual([{ contact_id: contacts[1] }]);
	}));

test("an order whose engineer is gone for good keeps its status, and isn't logged as assigned", () =>
	owner(async () => {
		const engineer = await value<number>(
			"insert into engineer(organization_id,name,email,phone,specialty,region,hourly_rate,hired_at,active) select organization_id,'Erased','erased@example.com',phone,specialty,region,hourly_rate,hired_at,1 from engineer where organization_id=? limit 1 returning id",
			[org],
		);
		const order = await addOrder("scheduled");
		const label = await labelOf("order", "number", order);
		await rows('update "order" set engineer_id=? where id=?', [engineer, order]);
		await removeOrder(order);
		await removeEngineer(engineer);
		await refused(
			"order",
			order,
			m.common_restore_first({ subject: `${m.activity_subject_engineer()} Erased`, label }),
		);
		await erase("engineer", engineer);
		expect(await restore("order", order, "Asked for")).toMatchObject({ leftOut: false });
		expect(await rows('select status, engineer_id from "order" where id=?', [order])).toEqual([
			{ status: "scheduled", engineer_id: null },
		]);
		expect(
			await rows(
				"select action, changes, note from activity where subject_type='order' and subject_id=? order by id desc limit 1",
				[String(order)],
			),
		).toEqual([{ action: "restored", changes: null, note: "Asked for" }]);
	}));

test("a unit whose location alone is gone comes back to its site", () =>
	owner(async () => {
		const id = await addUnit();
		const location = await value<number>(
			"insert into equipment_location(organization_id,site_id,name,position) values(?,?,'Restore dock',99) returning id",
			[org, site],
		);
		await rows("update equipment set location_id=? where id=?", [location, id]);
		await removeEquipment(id);
		await rows("delete from equipment_location where id=?", [location]);
		expect(await restore("equipment", id)).toMatchObject({ leftOut: false });
		expect(await rows("select site_id, location_id from equipment where id=?", [id])).toEqual([
			{ site_id: site, location_id: null },
		]);
	}));

/** A unit's plan remembers the last order it made: an optional link of two columns. */
async function linked() {
	const [unit, order] = [await addUnit(), await addOrder()];
	const plan = await addPlan(unit, order);
	return {
		unit,
		order,
		plan,
		link: async () =>
			(
				await rows(
					"select last_order_id, last_order_organization_id from maintenance_plan where id=?",
					[plan],
				)
			)[0],
		whole: { last_order_id: order, last_order_organization_id: org },
		empty: { last_order_id: null, last_order_organization_id: null },
	};
}
type Linked = Awaited<ReturnType<typeof linked>>;
const deletes = {
	unit: (each: Linked) => removeEquipment(each.unit),
	order: (each: Linked) => removeOrder(each.order),
};
const restores = {
	unit: (each: Linked) => restore("equipment", each.unit),
	order: (each: Linked) => restore("order", each.order),
};
const kinds = ["unit", "order"] as const;
const other = { unit: "order", order: "unit" } as const;

test.each(kinds.flatMap((gone) => kinds.map((back) => ({ gone, back }))))(
	"$gone deleted first, $back restored first: the link between them is whole again",
	({ gone, back }) =>
		owner(async () => {
			const each = await linked();
			await deletes[gone](each);
			await deletes[other[gone]](each);
			await restores[back](each);
			if (back === "unit") expect(await each.link()).toEqual(each.empty);
			await restores[other[back]](each);
			expect(await each.link()).toEqual(each.whole);
		}),
);

test.each(["live", "kept"])(
	"a %s plan's link to an order that isn't the restored one refuses",
	(plan) =>
		owner(async () => {
			const each = await linked();
			const label = await labelOf("order", "number", each.order);
			await deletes.order(each);
			if (plan === "kept") await deletes.unit(each);
			await rows(
				`update deletion_row set "values"=json_set("values",'$.last_order_id',999999) where deletion_id=? and cleared=1`,
				[await keptOf("order", each.order)],
			);
			await refused("order", each.order, m.common_restore_changed({ label }));
		}),
);

test("a link made since, or to an order that's erased, is left as it is", () =>
	owner(async () => {
		const each = await linked();
		await deletes.unit(each);
		await deletes.order(each);
		await restores.unit(each);
		const since = await addOrder();
		await rows(
			"update maintenance_plan set last_order_id=?, last_order_organization_id=? where id=?",
			[since, org, each.plan],
		);
		await restores.order(each);
		expect(await each.link()).toEqual({ ...each.whole, last_order_id: since });

		const second = await linked();
		await deletes.unit(second);
		await deletes.order(second);
		await erase("order", second.order);
		await restores.unit(second);
		expect(await second.link()).toEqual(second.empty);
	}));

test("the sweep deletes an erased unit's files and leaves a kept one's", () =>
	owner(async () => {
		const { bucket, objects } = memoryBucket();
		const units = [await addUnit(), await addUnit()];
		const keys = units.map((unit) => `${org}/equipment/restore-${unit}.pdf`);
		for (const [i, unit] of units.entries()) {
			await rows(
				"insert into equipment_document(organization_id,equipment_id,title,kind,object_key,content_type,size,filename) values(?,?,'Test','manual',?,'application/pdf',1,'unit.pdf')",
				[org, unit, keys[i]],
			);
			objects.set(keys[i], { value: new Uint8Array(1), uploaded: new Date(0) });
			await removeEquipment(unit);
		}
		await erase("equipment", units[0]);
		await sweepUnitDocuments(Temporal.Now.instant(), bucketStore(bucket));
		expect([...objects.keys()]).toEqual([keys[1]]);
	}));

test("a deletion names the operation that puts it back", () =>
	owner(async () => {
		const [unit, order] = [await addUnit(), await addOrder()];
		await removeEquipment(unit);
		await removeOrder(order);
		const operationOf = async (type: "equipment" | "order", id: number) =>
			(
				await db
					.select({ operation: deletion.operation })
					.from(deletion)
					.where(
						and(inTenant(deletion), eq(deletion.subjectType, type), eq(deletion.subjectId, id)),
					)
			)[0].operation;
		expect(await operationOf("equipment", unit)).toBe("record.delete");
		expect(await operationOf("order", order)).toBe("orders.delete");
	}));
