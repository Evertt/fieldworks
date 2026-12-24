import { expect, test, vi } from "vite-plus/test";

import { absences, reservations } from "#lib/engineers/extensions.ts";
import { approveProposals } from "#lib/orders/assistant/assistant.remote.ts";
import { suggestSlot } from "#lib/orders/server/triage.ts";
import * as extensions from "#lib/server/extensions.ts";
import { as, data, north, rows, value } from "#unit/lib/server/harness/index.ts";

test("new colleague visits, late starts and sickness change the next proposal", async () => {
	const org = "org-north";
	const id = await value<number>("select min(id) from engineer where organization_id=?", [org]);
	const now = Temporal.Instant.from("2038-02-01T06:00Z");
	const propose = (at = now) =>
		as(north.member, () =>
			suggestSlot(
				[{ id, name: "Sam", matches: true, specialty: "" }],
				"urgent",
				at.add({ hours: 4 }),
				at,
			),
		);
	expect(await propose()).toMatchObject({ day: "2038-02-01", time: "08:00" });
	const job = await value<number>(
		`insert into "order"(organization_id,customer_id,number,description,type,status,priority,scheduled_for,scheduled_until)
select ?,min(id),'BUSY-1','booked','repair','on_the_way','high',unixepoch('2038-02-01 08:00'),unixepoch('2038-02-01 10:15') from customer where organization_id=? returning id`,
		[org, org],
	);
	await rows("insert into order_colleague(organization_id,order_id,engineer_id) values(?,?,?)", [
		org,
		job,
		id,
	]);
	expect(await propose()).toMatchObject({ day: "2038-02-01", time: "11:30", jobsThatDay: 1 });
	expect(await propose(Temporal.Instant.from("2038-02-01T13:45Z"))).toMatchObject({
		time: "15:00",
	});
	expect(await propose(Temporal.Instant.from("2038-02-01T14:01Z"))).toMatchObject({
		day: "2038-02-02",
		time: "08:00",
	});
	await rows(
		`insert into workforce_absence(organization_id,engineer_id,start,"end",paid,state)
values(?,?,'2038-02-01','2038-02-03',1,'approved')`,
		[org, id],
	);
	expect(await propose()).toMatchObject({ day: "2038-02-03", time: "08:00" });
	await rows("update workforce_absence set end=null where organization_id=? and engineer_id=?", [
		org,
		id,
	]);
	expect(await propose()).toBeNull();
});

test("approval checks availability again, including earlier decisions in the same batch", async () => {
	const engineerId = await value<number>(
		"select max(id) from engineer where organization_id='org-north' and active=1",
	);
	for (const number of ["APP-1", "APP-2", "APP-3"]) {
		const id = await value<number>(
			`insert into "order"(organization_id,customer_id,number,description,type,status,priority)
select 'org-north',min(id),?,'test','breakdown','awaiting_acceptance','high' from customer where organization_id='org-north' returning id`,
			[number],
		);
		await rows(
			"insert into order_request(organization_id,order_id,reporter_name) values('org-north',?,'Contact')",
			[id],
		);
	}
	const day = "2039-02-01";
	const slot = (number: string, time: string) => ({ number, engineerId, day, time });
	const batch = () =>
		data(approveProposals, [
			slot("APP-1", "09:00"),
			slot("APP-2", "10:30"),
			slot("APP-3", "11:00"),
		]);
	expect(await as(north.member, batch)).toMatchObject({
		accepted: ["APP-1", "APP-3"],
		refused: ["APP-2"],
	});
	await rows(
		`insert into workforce_absence(organization_id,engineer_id,start,paid,state) values('org-north',?,?,1,'approved')`,
		[engineerId, day],
	);
	// Both reads must run under the same write lock or a leave approval can slip between them.
	const reads = vi.spyOn(extensions, "collect");
	try {
		expect(
			await as(north.member, () => data(approveProposals, [slot("APP-2", "14:00")])),
		).toMatchObject({
			accepted: [],
			refused: ["APP-2"],
			reasons: ["This engineer is unavailable. Choose another time or engineer."],
		});
		const absence = reads.mock.calls.find(([point]) => point === absences)?.[1] as { tx?: unknown };
		expect(absence.tx).toBeDefined();
		const reservation = reads.mock.calls.find(([point]) => point === reservations)?.[1] as {
			tx?: unknown;
		};
		expect(reservation.tx).toBe(absence.tx);
	} finally {
		reads.mockRestore();
	}
});
