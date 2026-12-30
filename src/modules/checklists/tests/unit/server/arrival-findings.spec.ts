import { beforeAll, expect, test } from "vite-plus/test";

import { getMyOrder } from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import { as, data, organizationId, rows, shltr, value } from "#unit/lib/server/harness/index.ts";

const org = organizationId("shltr");
let job: { id: number; number: string };
let door: number;
let source: string;
const issue = "Bottom seal damaged. Replace before use.";
const read = () => as(shltr.engineer, () => data(getMyOrder, job.number));

beforeAll(async () => {
	[job] = await rows<{ id: number; number: string }>(
		`select o.id, o.number from "order" o join engineer e on o.engineer_id = e.id join user u on e.user_id = u.id
		 where o.organization_id = ? and u.email = ? and o.status = 'scheduled'
		 and (select count(*) from order_unit where order_id = o.id) = 16 limit 1`,
		[org, shltr.engineer.email],
	);
	await rows(
		`update "order" set contact_name='Jo', contact_phone='0612345678', planning_remarks=null where id=?`,
		[job.id],
	);
	await rows(
		`update checklist_result set result='ok',remark=null where checklist_id in
		  (select id from checklist where equipment_id in (select equipment_id from order_unit where order_id=?))`,
		[job.id],
	);
	const latest = await rows<{ id: number; unit: number; number: string }>(
		`select * from (select c.id, c.equipment_id as unit, o.number,
		 row_number() over(partition by c.equipment_id order by c.completed_at desc, c.id desc) as row
		 from checklist c join "order" o on c.order_id=o.id
		 where c.equipment_id in (select equipment_id from order_unit where order_id=?)
		 and c.status='completed' and o.status in ('completed','invoiced') and c.completed_at <= unixepoch())
		 where row=1 order by id limit 4`,
		[job.id],
	);
	expect(latest).toHaveLength(4);
	door = latest[0].unit;
	source = latest[0].number;
	for (const [index, item] of latest.entries()) {
		await rows(
			"update checklist_result set result='nok', remark=? where checklist_id=? and position=0",
			[index === 0 ? issue : "Inspect hinge " + index, item.id],
		);
	}
	await rows("update equipment set serial_number='SYN-D-17' where id=?", [door]);
	await rows(
		`update customer_site set access_notes='Gate B, stop at the guard' where id=(select site_id from equipment where id=?)`,
		[door],
	);
	await rows(
		`insert or replace into order_site(organization_id,order_id,customer_id,site_id)
		   select organization_id,?,customer_id,site_id from equipment where id=?`,
		[job.id, door],
	);
	for (let i = 16; i < 25; i++) {
		const unit = await value<number>(
			`insert into equipment(organization_id,customer_id,site_id,category_id,serial_number,model,manufacturer,status,installed_at,warranty_until,qr_token)
			 select organization_id,customer_id,site_id,category_id,?,model,manufacturer,status,installed_at,warranty_until,? from equipment where id=? returning id`,
			["More-" + i, "More-" + i, door],
		);
		await rows(
			`insert into order_unit(organization_id,order_id,customer_id,equipment_id,position)
			 select organization_id,?,customer_id,id,? from equipment where id=?`,
			[job.id, i, unit],
		);
	}
	// A cancelled order and a private note on the source order cannot displace today's warning.
	const cancelled = await value<number>(
		`select c.order_id from checklist c join "order" o on c.order_id=o.id
		 where c.equipment_id=? and c.status='completed' and o.number<>? order by c.completed_at desc limit 1`,
		[door, source],
	);
	await rows(`update "order" set status='cancelled', planning_remarks='Replace D-17' where id=?`, [
		cancelled,
	]);
	await rows("update checklist set completed_at=unixepoch() where order_id=?", [cancelled]);
	await rows(
		`update checklist_result set result='nok', remark='Cancelled recommendation' where checklist_id in
		 (select id from checklist where order_id=? and equipment_id=?) and position=0`,
		[cancelled, door],
	);
});

test("the newest findings fill the lines that the site, contact and planner leave free", async () => {
	const { order, arrival } = await read();
	expect(order.units).toHaveLength(25);
	expect(arrival).toMatchObject({
		place: { detail: "Gate B, stop at the guard" },
		contact: { phone: "0612345678" },
		findings: [{ serial: expect.any(String) }],
	});
	const [newest] = arrival!.findings;

	await rows(`update "order" set contact_phone='' where id=?`, [job.id]);
	const { findings } = (await read()).arrival!;
	expect(findings).toHaveLength(2);
	expect(findings[0]).toEqual(newest);
	const times = findings.map(({ completedAt }) => completedAt.epochMilliseconds);
	expect(times).toEqual(times.toSorted((a, b) => b - a));

	await rows(
		`update "order" set contact_phone='0612345678', planning_remarks='Parts ready' where id=?`,
		[job.id],
	);
	expect((await read()).arrival).toMatchObject({ planning: "Parts ready", findings: [] });
});

test("a cancelled order's recommendation never replaces the finding before it", async () => {
	await rows(`update "order" set contact_phone='', planning_remarks=null where id=?`, [job.id]);
	await rows(
		"update checklist_result set result='ok', remark=null where result='nok' and organization_id=? and remark like 'Inspect hinge%'",
		[org],
	);
	expect((await read()).arrival?.findings).toMatchObject([
		{ unitId: door, number: source, serial: "SYN-D-17", text: issue },
	]);
});
