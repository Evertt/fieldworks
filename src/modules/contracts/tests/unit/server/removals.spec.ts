import { expect, test } from "vite-plus/test";

import { deleteEquipment } from "#lib/equipment/equipment.remote.ts";
import { operations } from "#lib/server/undo/operations.ts";
import { eraseDeletion, restoreDeletion } from "#lib/server/undo/restore.ts";
import { undoToken } from "#lib/server/undo/undo.ts";
import { deleteContract, bulkDeleteContracts } from "#modules/contracts/contracts.remote.ts";
import { removeContract } from "#modules/contracts/server/saving.ts";
import { contract } from "#modules/contracts/server/schema.ts";
import {
	as,
	north,
	organizationId,
	rows,
	value,
	submit,
	call,
} from "#unit/lib/server/harness/index.ts";
import { checkRemoval, keptOf } from "#unit/lib/server/undo/round-trip.test-support.ts";

const org = organizationId("north");
test("a contract comes back with its coverage, also in bulk", () =>
	as(north.owner, async () => {
		const id = await value<number>(
			"select c.id from contract c join contract_equipment e on e.contract_id=c.id where c.organization_id=? limit 1",
			[org],
		);
		await checkRemoval(org, contract, id, () => submit(deleteContract, { id: String(id) }));
		await checkRemoval(org, contract, id, () => call(bulkDeleteContracts, { ids: [id] }));
	}));

test("a contract doesn't come back over another one of its unit, nor a unit into two", () =>
	as(north.owner, async () => {
		const [{ unit, customer }] = await rows<{ unit: number; customer: number }>(
			`insert into equipment(organization_id,serial_number,model,manufacturer,category_id,status,customer_id,site_id,installed_at,warranty_until)
			 select organization_id,'COVERED',model,manufacturer,category_id,status,customer_id,site_id,installed_at,warranty_until from equipment where organization_id=? limit 1
			 returning id as unit, customer_id as customer`,
			[org],
		);
		const cover = async (number: string, from: string, until: string) => {
			const id = await value<number>(
				"insert into contract(organization_id,number,customer_id,level,starts_on,ends_on,monthly_fee,response_hours) values(?,?,?,'basic',?,?,100,24) returning id",
				[org, number, customer, from, until],
			);
			await rows(
				"insert into contract_equipment(customer_id,contract_id,equipment_id) values(?,?,?)",
				[customer, id, unit],
			);
			return id;
		};
		const restore = async (type: string, id: number) =>
			restoreDeletion(await keptOf(type, id), operations());
		const covered = "COVERED is already covered by ";

		const first = await cover("FIRST", "2030-01-01", "2030-12-31");
		const { undo } = await removeContract(first);
		const second = await cover("SECOND", "2030-12-31", "2031-05-31");
		await expect(restore("contract", first)).rejects.toThrow(`${covered}SECOND`);
		await expect(undoToken(undo!.token, operations())).rejects.toThrow(`${covered}SECOND`);
		expect(await rows("select id from contract where id=?", [first])).toEqual([]);
		await rows("update contract set starts_on='2031-01-01' where id=?", [second]);
		await restore("contract", first);

		await submit(deleteEquipment, { id: String(unit) });
		await rows("update contract set starts_on='2030-06-01' where id=?", [second]);
		await expect(restore("equipment", unit)).rejects.toThrow(covered);
	}));

test("a contract comes back without the units that are erased or another customer's by now", () =>
	as(north.owner, async () => {
		const [{ customer, site }] = await rows<{ customer: number; site: number }>(
			"select customer_id as customer, site_id as site from equipment where organization_id=? limit 1",
			[org],
		);
		const addUnit = (serial: string) =>
			value<number>(
				`insert into equipment(organization_id,serial_number,model,manufacturer,category_id,status,customer_id,site_id,installed_at,warranty_until)
				 select organization_id,?,model,manufacturer,category_id,status,customer_id,site_id,installed_at,warranty_until from equipment where customer_id=? and site_id=? limit 1 returning id`,
				[serial, customer, site],
			);
		const id = await value<number>(
			"insert into contract(organization_id,number,customer_id,level,starts_on,ends_on,monthly_fee,response_hours) values(?,'PARTLY',?,'basic','2032-01-01','2032-12-31',100,24) returning id",
			[org, customer],
		);
		const units = [await addUnit("ERASED"), await addUnit("MOVED"), await addUnit("STAYED")];
		for (const unit of units)
			await rows(
				"insert into contract_equipment(customer_id,contract_id,equipment_id) values(?,?,?)",
				[customer, id, unit],
			);
		await removeContract(id);
		await submit(deleteEquipment, { id: String(units[0]) });
		await rows(
			`update equipment set (customer_id, site_id, location_id) =
			 (select customer_id, id, null from customer_site where organization_id=? and customer_id<>? limit 1) where id=?`,
			[org, customer, units[1]],
		);
		const kept = await keptOf("contract", id);
		await expect(restoreDeletion(kept, operations())).rejects.toThrow("ERASED");
		await eraseDeletion(await keptOf("equipment", units[0]));
		expect(await restoreDeletion(kept, operations())).toMatchObject({
			subject: { label: "PARTLY" },
			leftOut: true,
		});
		expect(
			await rows("select equipment_id from contract_equipment where contract_id=?", [id]),
		).toEqual([{ equipment_id: units[2] }]);
	}));
