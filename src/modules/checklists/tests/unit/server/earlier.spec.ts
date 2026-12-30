/** Prior findings are evidence for a particular unit and point, never today's answers. */
import { beforeAll, expect, test } from "vite-plus/test";

import { getFieldChecklists } from "#modules/checklists/engineer/checklists.remote.ts";
import { getMyOrder } from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import {
	as,
	call,
	data,
	north,
	organizationId,
	rows,
	shltr,
	value,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";

const org = organizationId("shltr");
let job: { id: number; number: string };
let door: number;
let earlier: number;
const read = () => as(shltr.engineer, () => data(getFieldChecklists, job.number));

beforeAll(async () => {
	[job] = await rows<{ id: number; number: string }>(
		`select o.id, o.number from "order" o join engineer e on o.engineer_id = e.id join user u on e.user_id = u.id
		 where o.organization_id = ? and u.email = ? and o.status = 'scheduled'
		 and (select count(*) from checklist where order_id = o.id) = 16 limit 1`,
		[org, shltr.engineer.email],
	);
	await rows(`update "order" set status = 'in_progress' where id = ?`, [job.id]);
	door = await value<number>(
		"select equipment_id from checklist where order_id = ? order by id limit 1",
		[job.id],
	);
	await rows("update equipment set serial_number = 'D-17' where id = ?", [door]);
	// Two finished inspections on that unit, both by someone else.
	const [last, older] = await rows<{ id: number; order_id: number }>(
		`select c.id, c.order_id from checklist c join "order" o on c.order_id = o.id
		 where c.equipment_id = ? and c.status = 'completed' and o.status in ('completed','invoiced')
		 order by c.completed_at desc limit 2`,
		[door],
	);
	earlier = last.id;
	for (const [visit, date, remark] of [
		[last, "2024-06-07", "Wear on D-17"],
		[older, "2023-06-07", "Old wear on D-17"],
	] as const) {
		await rows(`update "order" set engineer_id = null where id = ?`, [visit.order_id]);
		await rows("update checklist set kind='inspection', completed_at = unixepoch(?) where id = ?", [
			date,
			visit.id,
		]);
		await rows(
			"update checklist_result set result='nok', remark=? where checklist_id=? and position=0",
			[remark, visit.id],
		);
	}
});

test("only D-17 shows the newest dated finding, while every answer starts empty", async () => {
	const { checklists } = await read();
	expect(checklists).toHaveLength(16);
	const current = checklists.find((each) => each.unit.serialNumber === "D-17")!;
	const first = current.results[0];
	expect(current.earlier[first.id]).toMatchObject({
		remark: "Wear on D-17",
		result: "nok",
		completedAt: Temporal.Instant.from("2024-06-07T00:00Z"),
	});
	expect(JSON.stringify(checklists.filter((each) => each.unit.id !== door))).not.toContain(
		"Wear on D-17",
	);
	expect(
		checklists
			.flatMap((each) => each.results)
			.every((point) => point.result === null && point.remark === null),
	).toBe(true);
});

const briefing = () => as(shltr.engineer, async () => (await data(getMyOrder, job.number)).arrival);

test("the meeting gate, job contact and one dated D-17 finding lead to the right earlier work", async () => {
	const gate = await value<number>(
		`insert into customer_site (organization_id, customer_id, name, address, city, country, access_notes)
		 select organization_id, customer_id, 'Atlas', 'Teststraat 1', 'Ede', 'NL', 'Gate B' from "order" where id=? returning id`,
		[job.id],
	);
	await rows(
		`insert or replace into order_site(organization_id,order_id,customer_id,site_id)
		   select organization_id,id,customer_id,? from "order" where id=?`,
		[gate, job.id],
	);
	await rows(
		`update "order" set contact_name='Jo', contact_phone='0612345678', planning_remarks=null where id=?`,
		[job.id],
	);
	// This is the only rejection on a latest checklist.
	await rows(
		`update checklist_result set result='ok',remark=null where result='nok' and checklist_id in
		  (select id from checklist where equipment_id in (select equipment_id from checklist where order_id=?))
		 and not (checklist_id in (select id from checklist where equipment_id=?) and position=0)`,
		[job.id, door],
	);
	const number = await value<string>(
		`select o.number from "order" o join checklist c on c.order_id=o.id where c.id=?`,
		[earlier],
	);
	expect(await briefing()).toMatchObject({
		place: { name: "Atlas", detail: "Gate B", url: expect.stringContaining("Teststraat") },
		contact: { name: "Jo", phone: "0612345678" },
		findings: [
			{
				number,
				serial: "D-17",
				completedAt: Temporal.Instant.from("2024-06-07T00:00Z"),
				text: "Wear on D-17",
			},
		],
	});
	expect((await withoutModule("shltr", "checklists", briefing))?.findings).toEqual([]);
	await rows("update customer_site set access_notes='Gate C' where id=?", [gate]);
	await rows(`update "order" set planning_remarks='Roller ready at reception' where id=?`, [
		job.id,
	]);
	expect(await briefing()).toMatchObject({
		place: { detail: "Gate C" },
		planning: "Roller ready at reception",
		findings: [],
	});
	await rows(`update "order" set planning_remarks=null where id=?`, [job.id]);
	expect((await briefing())?.findings).toMatchObject([{ text: "Wear on D-17" }]);
	// A replacement template with new item IDs and a clean inspection retires the old rejection.
	const previous = await value<number>(
		"update checklist_result set result='ok',remark=null where checklist_id=? and position=0 returning template_item_id",
		[earlier],
	);
	await rows(
		"update checklist_result set template_item_id=900002 where checklist_id=? and position=0",
		[earlier],
	);
	expect(await briefing()).toMatchObject({ findings: [] });
	await rows("update checklist_result set template_item_id=? where checklist_id=? and position=0", [
		previous,
		earlier,
	]);
});

test("a later clean pass supersedes old wear, while N/A alone does not", async () => {
	const prior = async () => {
		const current = (await read()).checklists.find((each) => each.unit.id === door)!;
		return current.earlier[current.results[0].id];
	};
	await rows(
		"update checklist_result set result='ok', remark=null where checklist_id=? and position=0",
		[earlier],
	);
	expect(await prior()).toBeUndefined();
	await rows("update checklist_result set result='na' where checklist_id=? and position=0", [
		earlier,
	]);
	expect(await prior()).toMatchObject({ remark: "Old wear on D-17" });
});

test("an OK with a repair note is history, and a new point with the same wording is not a match", async () => {
	await rows(
		"update checklist_result set result='ok', remark='Repaired' where checklist_id=? and position=0",
		[earlier],
	);
	const current = (await read()).checklists.find((each) => each.unit.id === door)!;
	const first = current.results[0];
	expect(current.earlier[first.id]).toMatchObject({ result: "ok", remark: "Repaired" });
	await rows(
		"update checklist_result set result='nok', remark='Another issue' where checklist_id=? and position=1",
		[earlier],
	);
	await rows("update checklist_result set template_item_id=900001 where id=?", [first.id]);
	await rows("update checklist_result set template_item_id=null where id=?", [
		current.results[1].id,
	]);
	const changed = (await read()).checklists.find((each) => each.unit.id === door)!;
	expect(changed.earlier[first.id]).toBeUndefined();
	expect(changed.earlier[current.results[1].id]).toBeUndefined();
	expect(changed.history).toMatchObject([
		{ text: first.text, remark: "Repaired", result: "ok" },
		{ text: current.results[1].text, remark: "Another issue", result: "nok" },
	]);
});

test("a draft, an unfinished order and an engineer who lost the assignment cannot supply history", async () => {
	const byDoor = async () => (await read()).checklists.find((each) => each.unit.id === door)!;
	await rows(
		"update checklist_result set result='nok', remark='Unavailable history' where checklist_id=? and position=0",
		[earlier],
	);
	expect(JSON.stringify(await byDoor())).toContain("Unavailable history");
	await rows("update checklist set status='draft' where id=?", [earlier]);
	expect(JSON.stringify(await byDoor())).not.toContain("Unavailable history");
	await rows("update checklist set status='completed' where id=?", [earlier]);
	await rows(
		`update "order" set status='in_progress' where id=(select order_id from checklist where id=?)`,
		[earlier],
	);
	expect(JSON.stringify(await byDoor())).not.toContain("Unavailable history");
	const lookup = () => call(getFieldChecklists, job.number);
	expect(await as(shltr.customer, lookup)).toMatchObject({ status: 403 });
	expect(await as(north.engineer, lookup)).toMatchObject({ status: 404 });
	expect(
		await withoutModule("shltr", "checklists", () => as(shltr.engineer, lookup)),
	).toMatchObject({ status: 404 });
	await rows(`update "order" set engineer_id=null where id=?`, [job.id]);
	expect(await as(shltr.engineer, lookup)).toMatchObject({ status: 404 });
	expect(await as(shltr.engineer, () => call(getMyOrder, job.number))).toMatchObject({
		status: 404,
	});
});
