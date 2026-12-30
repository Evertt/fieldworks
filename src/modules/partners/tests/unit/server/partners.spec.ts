import { expect, test, vi } from "vite-plus/test";

import { getSubjectActivity } from "#lib/components/activity/activity.remote.ts";
import { acceptReportedOrder, rejectReportedOrder } from "#lib/orders/detail/acceptance.remote.ts";
import { updateOrder } from "#lib/orders/order.remote.ts";
import { saveOrderTime, deleteOrderTime } from "#lib/orders/remotes.ts";
import { createOrders, transitionOrder } from "#lib/orders/server/index.ts";
import { db } from "#lib/server/db/index.ts";
import {
	decidePartner,
	finishOrder,
	getCompanies,
	getShares,
	selectPartnerPhoto,
	partnerNote,
	requestPartner,
	sendOrder,
	withdrawOrder,
} from "#modules/partners/partners.remote.ts";
import { sharedPhoto } from "#modules/partners/server/card.ts";
import { editForm, orderId } from "#unit/lib/orders/server/order-form.test-support.ts";
import {
	as,
	call,
	data,
	north,
	rows,
	shltr,
	south,
	submit,
	value,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";

const files = vi.hoisted(() => new Map<string, Uint8Array>());
vi.mock("#lib/server/files/photos.ts", async (base) => ({
	...(await base<object>()),
	photoStore: () => ({
		get: async (key: string) => files.get(key) ?? null,
		put: async (key: string, bytes: Uint8Array) => {
			files.set(key, bytes);
		},
	}),
}));
const company = (org: string, peer: string) =>
	value<number>("select max(id) from partnership where organization_id=? and peer=?", [
		"org-" + org,
		"org-" + peer,
	]);
const demo = async (state: string) =>
	(
		await rows<{ id: number; number: string; orderId: number; copy: string }>(
			`select s.id,o.number,o.id orderId,s.number copy from partner_share s join "order" o on o.id=s.order_id where s.incoming=0 and s.key=?`,
			["demo-" + state],
		)
	)[0];
const read = (number: string) => as(north.member, () => data(getShares, number));
const accept = (id: number) =>
	as(shltr.member, () =>
		submit(acceptReportedOrder, { id: String(id), engineerId: "", day: "", time: "" }),
	);

test("only managers invite by exact code and only the recipient can accept", async () => {
	expect((await as(north.member, () => call(getCompanies))).status).toBe(403);
	for (const code of ["nor", "north", "sout%", "amex"])
		expect((await as(north.owner, () => submit(requestPartner, { code }))).status).toBe(400);
	expect((await as(north.owner, () => submit(requestPartner, { code: "south" }))).status).toBe(200);
	const sender = String(await company("north", "south"));
	const target = String(await company("south", "north"));
	expect((await as(south.owner, () => submit(requestPartner, { code: "north" }))).status).toBe(400);
	expect(
		(await as(north.owner, () => submit(decidePartner, { id: sender, action: "accept" }))).status,
	).toBe(400);
	expect(
		(await as(south.owner, () => submit(decidePartner, { id: target, action: "reject" }))).status,
	).toBe(200);
	expect(await value("select state from partnership where id=?", [sender])).toBe("rejected");
	await as(north.owner, () => submit(requestPartner, { code: "south" }));
	const next = String(await company("north", "south"));
	expect(
		(await as(south.owner, () => submit(decidePartner, { id: target, action: "accept" }))).status,
	).toBe(400);
	expect(
		(await as(north.owner, () => submit(decidePartner, { id: next, action: "withdraw" }))).status,
	).toBe(200);
	// Both companies' logs say what became of it, with a link to where it is.
	for (const [who, id, before] of [
		[north.owner, next, "Request sent"],
		[south.owner, String(await company("south", "north")), "Request received"],
	] as const) {
		const [entry] = await as(who, () => data(getSubjectActivity, { type: "partnership", id }));
		expect(entry).toMatchObject({
			action: "updated",
			changes: [{ field: "status", before, after: "Withdrawn" }],
			subject: { target: { id } },
		});
	}
	// The settings show the partners to managers alone: a planner's entry has no link there.
	const [entry] = await as(north.member, () =>
		data(getSubjectActivity, { type: "partnership", id: next }),
	);
	expect(entry.subject).toMatchObject({ type: "partnership", target: null });
});

test("South cannot read North's card, photos or change either party's records", async () => {
	const job = await demo("completed");
	const partnerId = String(await company("north", "shltr"));
	await as(south.owner, async () => {
		expect((await call(getShares, job.number)).status).toBe(404);
		expect((await submit(sendOrder, { orderId: String(job.orderId), partnerId })).status).toBe(404);
		expect((await submit(decidePartner, { id: partnerId, action: "end" })).status).toBe(404);
		expect((await submit(withdrawOrder, { id: String(job.id) })).status).toBe(404);
		expect((await submit(partnerNote, { id: String(job.id), note: "bad" })).status).toBe(404);
		expect((await call(finishOrder, job.id)).status).toBe(404);
		await expect(sharedPhoto(job.id, 0)).rejects.toMatchObject({ status: 404 });
	});
	await withoutModule("north", "partners", async () =>
		expect((await as(north.owner, () => call(getShares, job.number))).status).toBe(404),
	);
	expect((await as(north.customer, () => call(getShares, job.number))).status).toBe(403);
});

test("a disabled peer cannot receive new work or block a local edit", async () => {
	const job = await demo("rejected");
	const partnerId = String(await company("north", "shltr"));
	await withoutModule("shltr", "partners", async () => {
		expect(
			(await as(north.member, () => submit(sendOrder, { partnerId, orderId: String(job.orderId) })))
				.status,
		).toBe(400);
		const active = await demo("in_progress");
		const input = await editForm(north.member, active.number, { description: "Local change" });
		await as(north.member, () => submit(updateOrder, input));
		expect((await editForm(north.member, active.number)).description).toBe("Local change");
	});
});

test("sharing never redirects the work to a different customer on edit", async () => {
	const job = await demo("scheduled");
	const customerId = String(
		await value("select min(id) from customer where organization_id='org-north'"),
	);
	const input = await editForm(north.member, job.number, {
		customerId,
		description: "Private for another customer",
	});
	expect((await as(north.member, () => submit(updateOrder, input))).status).toBe(400);
	expect((await editForm(shltr.member, job.copy)).description).not.toContain("Private");
});

test("the meeting site follows the order with and without units, without private or unrelated details", async () => {
	const [unit] = await rows<{ id: number; owner: number; site: number }>(
		"select id,customer_id owner,site_id site from equipment where organization_id='org-north' limit 1",
	);
	const site = (name: string) =>
		value<number>(
			"insert into customer_site(organization_id,customer_id,name,address,city,country,access_notes) values('org-north',?,?,?,'Ede','NL','Private code') returning id",
			[unit.owner, name, name + " 17"],
		);
	const meeting = await site("Meeting");
	const unrelated = await site("Unrelated");
	const partnerId = String(await company("north", "shltr"));
	for (const units of [[], [unit.id]]) {
		const [job] = await as(north.member, () =>
			db.transaction((tx) =>
				createOrders(tx, [
					{ customerId: unit.owner, units, type: "repair", description: "Visit", siteId: meeting },
				]),
			),
		);
		expect(
			await as(north.member, () => submit(sendOrder, { orderId: String(job.id), partnerId })),
		).toMatchObject({ status: 200 });
		const [share] = (await read(job.number)).shares;
		const copy = await orderId(share.number, "org-shltr");
		expect(
			await rows(
				"select s.address,s.access_notes from order_site o join customer_site s on s.id=o.site_id where o.order_id=?",
				[copy],
			),
		).toMatchObject([{ address: "Meeting 17", access_notes: null }]);
		expect(await value("select count(*) from order_unit where order_id=?", [copy])).toBe(
			units.length,
		);
	}
	expect(
		await value(
			"select count(*) from partner_site where organization_id='org-shltr' and peer='org-north' and source=?",
			[String(unrelated)],
		),
	).toBe(0);
});

test("a second order reuses the same customer, site and serial and a rejection comes back", async () => {
	const [unit] = await rows<{ id: number; owner: number; serial: string }>(
		"select id,customer_id owner,serial_number serial from equipment where organization_id='org-north' limit 1",
	);
	const partnerId = String(await company("north", "shltr"));
	for (let i = 0; i < 2; i++) {
		const [job] = await as(north.member, () =>
			db.transaction((tx) =>
				createOrders(tx, [
					{
						customerId: unit.owner,
						units: [unit.id],
						type: "repair",
						description: "Inspect drive",
					},
				]),
			),
		);
		const send = () =>
			as(north.member, () =>
				submit(sendOrder, { orderId: String(job.id), partnerId, message: "Front door" }),
			);
		expect(await send()).toMatchObject({ status: 200 });
		expect((await send()).status).toBe(400);
		const [row] = (await read(job.number)).shares;
		expect(row.status).toBe("awaiting_acceptance");
		const id = String(await orderId(row.number, "org-shltr"));
		expect(
			(await as(shltr.member, () => submit(rejectReportedOrder, { id, reason: "No capacity" })))
				.status,
		).toBe(200);
		expect((await read(job.number)).shares[0]).toMatchObject({
			status: "rejected",
			reason: "No capacity",
		});
	}
	expect(
		await value(
			"select count(*) from partner_customer where organization_id='org-shltr' and source=?",
			[unit.owner],
		),
	).toBe(1);
	expect(
		await value(
			"select count(*) from equipment where organization_id='org-shltr' and serial_number=?",
			[unit.serial],
		),
	).toBe(1);
});

test("shared days use Amsterdam time and moving a local window preserves its duration across DST", async () => {
	const job = await demo("quote");
	const change = async (on: string, time: string, zone = "Europe/Amsterdam") => {
		const input = await editForm(north.member, job.number, {
			scheduledFor: on,
			scheduledTime: time,
			description: "Inspect " + zone,
		});
		await as(north.member, () => submit(updateOrder, input), { timeZone: zone });
	};
	await change("2027-03-26", "01:00");
	const input = await editForm(shltr.member, job.copy, {
		scheduledFor: "2027-03-26",
		scheduledTime: "09:00",
		scheduledUntil: "2027-03-26",
		untilTime: "11:00",
	});
	await as(shltr.member, () => submit(updateOrder, input));
	await change("2027-03-25", "20:00", "America/New_York");
	expect((await read(job.number)).shares[0].day).toBe("2027-03-26");
	await change("2027-03-29", "01:00");
	expect(
		await rows(
			`select datetime(scheduled_for,'unixepoch') start, datetime(scheduled_until,'unixepoch') finish from "order" where id=?`,
			[Number(input.id)],
		),
	).toEqual([{ start: "2027-03-29 07:00:00", finish: "2027-03-29 09:00:00" }]);
	await change("", "");
	expect(
		await rows(`select scheduled_for,scheduled_until from "order" where id=?`, [Number(input.id)]),
	).toEqual([{ scheduled_for: null, scheduled_until: null }]);
});

test("local edits survive a conflicting sender edit while independent fields follow", async () => {
	const job = await demo("quote");
	const local = await editForm(shltr.member, job.copy, { description: "Local work" });
	await as(shltr.member, () => submit(updateOrder, local));
	const sender = await editForm(north.member, job.number, {
		priority: "high",
		description: "Different work",
		scheduledFor: "2027-03-08",
		scheduledTime: "10:00",
	});
	await as(north.member, () => submit(updateOrder, sender));
	const copy = await editForm(shltr.member, job.copy);
	expect(copy).toMatchObject({
		description: "Local work",
		priority: "high",
		scheduledFor: "2027-03-08",
	});
	expect((await read(job.number)).shares[0].conflicts).toEqual(["description"]);
	expect(await as(north.member, () => submit(withdrawOrder, { id: String(job.id) }))).toMatchObject(
		{ status: 200 },
	);
	expect((await editForm(shltr.member, job.copy)).status).toBe("cancelled");
	expect((await read(job.number)).shares[0].status).toBe("withdrawn");
});

test("a received order can travel on but not back to any ancestor", async () => {
	const id = String(await company("south", "shltr"));
	expect(
		await as(south.owner, () => submit(decidePartner, { id, action: "accept" })),
	).toMatchObject({ status: 200 });
	const job = await demo("scheduled");
	const copyId = String(await orderId(job.copy, "org-shltr"));
	const forward = async (peer: string) => {
		const partnerId = String(await company("shltr", peer));
		return as(shltr.member, () => submit(sendOrder, { orderId: copyId, partnerId }));
	};
	expect((await forward("north")).status).toBe(400);
	expect(await forward("south")).toMatchObject({ status: 200 });
	const received = await value<number>(
		"select order_id from partner_share where organization_id='org-south' and incoming=1",
	);
	await as(south.member, () =>
		db.transaction((tx) => transitionOrder(tx, { verb: "accept", id: received })),
	);
	await as(north.owner, () => submit(requestPartner, { code: "south" }));
	const back = String(await company("south", "north"));
	await as(south.owner, () => submit(decidePartner, { id: back, action: "accept" }));
	expect(
		(
			await as(south.member, () =>
				submit(sendOrder, { orderId: String(received), partnerId: back }),
			)
		).status,
	).toBe(400);
	expect(await as(north.member, () => submit(withdrawOrder, { id: String(job.id) }))).toMatchObject(
		{ status: 200 },
	);
	expect(await value('select status from "order" where id=?', [received])).toBe("cancelled");
});

test("accept, plan, travel and return signed work without completing the original", async () => {
	const job = await demo("awaiting_acceptance");
	const id = await orderId(job.copy, "org-shltr");
	expect(await accept(id)).toMatchObject({ status: 200 });
	expect((await read(job.number)).shares[0].status).toBe("quote");
	const engineerId = await value<number>(
		"select id from engineer where organization_id='org-shltr' and user_id is not null order by id limit 1",
	);
	await as(shltr.member, () =>
		db.transaction((tx) =>
			transitionOrder(tx, {
				verb: "plan",
				id,
				engineerId,
				day: Temporal.PlainDate.from("2027-04-04"),
				time: "09:00",
			}),
		),
	);
	expect((await read(job.number)).shares[0]).toMatchObject({
		status: "scheduled",
		day: "2027-04-04",
	});
	const share = String(await value("select id from partner_share where order_id=?", [id]));
	await as(shltr.member, () => submit(partnerNote, { id: share, note: "For North" }));
	expect((await read(job.number)).shares[0].note).toBeNull();
	for (const verb of ["depart", "start"] as const) {
		await as(shltr.engineer, () => db.transaction((tx) => transitionOrder(tx, { verb, id })));
		expect((await read(job.number)).shares[0].status).toBe(
			verb === "depart" ? "on_the_way" : "in_progress",
		);
		expect(
			(await as(north.member, () => submit(withdrawOrder, { id: String(job.id) }))).status,
		).toBe(400);
	}
	const addPhoto = (key: string) =>
		value<number>(
			"insert into order_photo(organization_id,order_id,position,object_key,content_type,size) values('org-shltr',?,1,?,'image/png',3) returning id",
			[id, key],
		);
	const selected = await addPhoto("org-shltr/orders/test");
	const extra = await addPhoto("org-shltr/orders/internal");
	files.set("org-shltr/orders/test", new Uint8Array([1, 2, 3]));
	const choice = { id: share, photoId: String(selected), action: "share" };
	expect(await as(north.member, () => submit(selectPartnerPhoto, choice))).toMatchObject({
		status: 404,
	});
	expect(await as(shltr.member, () => submit(selectPartnerPhoto, choice))).toMatchObject({
		status: 200,
	});
	expect(
		await as(shltr.member, () => submit(selectPartnerPhoto, { ...choice, photoId: "99999999" })),
	).toMatchObject({ status: 404 });
	const hidden = await addPhoto("org-shltr/orders/private");
	const privateChoice = { ...choice, photoId: String(hidden) };
	expect((await as(shltr.member, () => submit(selectPartnerPhoto, privateChoice))).status).toBe(
		200,
	);
	await rows("update order_photo set scope='internal' where id=?", [hidden]);
	expect((await as(shltr.member, () => submit(selectPartnerPhoto, privateChoice))).status).toBe(
		404,
	);
	expect(
		(
			await as(shltr.member, () =>
				submit(selectPartnerPhoto, { ...privateChoice, action: "remove" }),
			)
		).status,
	).toBe(200);
	expect(
		JSON.parse(
			await value<string>("select selected_photos from partner_share where id=?", [share]),
		),
	).toEqual([selected]);
	await rows(
		"insert into order_line(organization_id,order_id,material_id,quantity,unit_price) select organization_id,?,id,1,12345 from material where organization_id='org-shltr' and stock>10 limit 1",
		[id],
	);
	await as(shltr.engineer, () =>
		db.transaction((tx) =>
			transitionOrder(tx, {
				verb: "complete",
				id,
				signoff: { signerName: "Noor", signature: "customer", engineerSignature: "engineer" },
			}),
		),
	);
	const card = await read(job.number);
	expect(card.open).toBe(true);
	const result = card.shares[0].result!;
	expect(result.parts).toHaveLength(1);
	expect(Object.keys(result.parts[0]).sort((a, b) => a.localeCompare(b))).toEqual([
		"name",
		"quantity",
		"sku",
		"unit",
	]);
	expect(result.photos).toBe(1);
	expect(files.has("org-north/partner-photos/demo-awaiting_acceptance/" + selected)).toBe(true);
	expect(files.has("org-north/partner-photos/demo-awaiting_acceptance/" + hidden)).toBe(false);
	expect((await as(shltr.member, () => submit(selectPartnerPhoto, privateChoice))).status).toBe(
		404,
	);
	files.delete("org-shltr/orders/test");
	const response = await as(north.member, () => sharedPhoto(job.id, 0));
	expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([1, 2, 3]);
	await expect(as(north.member, () => sharedPhoto(job.id, 1))).rejects.toMatchObject({
		status: 404,
	});
	files.set("org-shltr/orders/internal", new Uint8Array([4, 5, 6]));
	expect(
		await as(shltr.member, () => submit(selectPartnerPhoto, { ...choice, photoId: String(extra) })),
	).toMatchObject({ status: 200 });
	expect((await read(job.number)).shares[0].result?.photos).toBe(2);
	expect(card.shares[0]).toMatchObject({
		status: "completed",
		note: "For North",
		result: { signoff: { signerName: "Noor", engineerSignature: "engineer" } },
	});
	const time = { orderId: String(id), day: "2026-12-24", workStart: "08:00", workEnd: "10:00" };
	expect(await as(shltr.engineer, () => submit(saveOrderTime, time))).toMatchObject({
		status: 200,
	});
	expect((await read(job.number)).shares[0].result).toMatchObject({
		hours: 2,
		signoff: { signerName: "Noor" },
	});
	const entryId = String(await value("select id from order_time where order_id=?", [id]));
	await as(shltr.member, () => submit(saveOrderTime, { ...time, entryId, correctionMinutes: -15 }));
	expect((await read(job.number)).shares[0].result?.hours).toBe(1.75);
	await as(shltr.member, () => submit(deleteOrderTime, { id: entryId }));
	expect((await read(job.number)).shares[0].result?.hours).toBe(0);
	expect(await as(north.member, () => call(finishOrder, job.id))).toMatchObject({ status: 200 });
	expect((await read(job.number)).open).toBe(false);
});

test("ending withdraws undecided orders but retains finished work", async () => {
	const job = await demo("rejected");
	const partnerId = String(await company("north", "shltr"));
	expect(
		await as(north.member, () => submit(sendOrder, { orderId: String(job.orderId), partnerId })),
	).toMatchObject({ status: 200 });
	const id = String(await company("shltr", "north"));
	expect(await as(shltr.owner, () => submit(decidePartner, { id, action: "end" }))).toMatchObject({
		status: 200,
	});
	expect((await read(job.number)).shares.some((row) => row.status === "withdrawn")).toBe(true);
	const done = await demo("completed");
	expect((await read(done.number)).shares[0].result).toMatchObject({ hours: 2.5, photos: 1 });
	expect(
		await value(
			"select count(*) from activity where organization_id='org-north' and note like '%SHLTR%'",
		),
	).toBeGreaterThan(0);
});

test("parallel assignments have independent scopes and block premature one-click completion", async () => {
	await as(north.owner, () => submit(requestPartner, { code: "south" }));
	const invitation = await company("south", "north");
	await as(south.owner, () => submit(decidePartner, { id: String(invitation), action: "accept" }));
	const declined = await demo("rejected");
	const partnerId = String(await company("north", "south"));
	expect(
		await as(north.member, () =>
			submit(sendOrder, { orderId: String(declined.orderId), partnerId }),
		),
	).toMatchObject({ status: 200 });
	const pending = await demo("quote");
	expect(
		await as(north.member, () =>
			submit(sendOrder, { orderId: String(pending.orderId), partnerId }),
		),
	).toMatchObject({ status: 200 });
	expect((await read(pending.number)).partners).toEqual([]);
	const job = await demo("completed");
	const send = {
		orderId: String(job.orderId),
		partnerId: String(await company("north", "south")),
		message: "Inspect wiring",
	};
	expect(await as(north.member, () => submit(sendOrder, send))).toMatchObject({ status: 200 });
	expect(await as(north.member, () => submit(sendOrder, send))).toHaveProperty("issues");
	const card = await read(job.number);
	expect(card.shares).toHaveLength(2);
	expect(card.canFinish).toBe(false);
	expect((await as(north.member, () => call(finishOrder, job.id))).status).toBe(400);
	const added = card.shares.find((s) => s.message === "Inspect wiring")!;
	await as(north.member, () => submit(withdrawOrder, { id: String(added.id) }));
	expect((await read(job.number)).canFinish).toBe(true);
});
