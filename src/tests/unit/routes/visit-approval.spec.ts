import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

import { setOrderStatus } from "#lib/orders/order-status.remote.ts";
import {
	deletePhoto,
	saveOrderTime,
	proposeCorrection,
	cancelCorrection,
	signInPortal,
	signInPerson,
	getVisitVersions,
} from "#lib/orders/remotes.ts";
import { approvedCopy } from "#lib/orders/server/approval.ts";
import { transitionOrder } from "#lib/orders/server/lifecycle.ts";
import { db } from "#lib/server/db/index.ts";
import { notificationTray } from "#lib/server/notifications/index.ts";
import { completeVisit, getMyOrder, prepareVisit } from "#routes/(field)/my/portal.remote.ts";
import { GET } from "#routes/work-orders/[id]/+server.ts";
import {
	as,
	call,
	data,
	north,
	south,
	rows,
	submit,
	value,
} from "#unit/lib/server/harness/index.ts";
import { pdfTexts } from "#unit/pdf.test-support.ts";
import { drawn } from "#unit/signature.test-support.ts";

beforeEach(() => {
	vi.stubEnv("VITE_VISIT_APPROVAL", "1");
});
afterEach(() => {
	vi.unstubAllEnvs();
});

async function job() {
	const [found] = await rows<{ id: number; number: string; customerId: number }>(
		`select o.id,o.number,o.customer_id as customerId from "order" o
		 join engineer e on e.id=o.engineer_id join user u on u.id=e.user_id
		 where o.organization_id='org-north' and u.email=? and o.status='scheduled'
		 and o.type not in ('maintenance','inspection')
		 and not exists (select 1 from checklist where order_id=o.id)
		 order by o.id limit 1`,
		[north.engineer.email],
	);
	await rows(`update "order" set status='in_progress',labor_hours=2 where id=?`, [found.id]);
	return found;
}
const marks = { engineerSignature: drawn, signature: drawn, signerName: "Robin Customer" };
const request = (job: { id: number; customerId: number }) => ({
	id: job.id,
	customerId: job.customerId,
	result: "Replaced the roller.",
	recipients: [] as string[],
});
const pdf = (id: number) =>
	as(north.member, async () => {
		const open = GET as (event: { params: { id: string } }) => Promise<Response>;
		return pdfTexts(
			new Uint8Array(await (await open({ params: { id: String(id) } })).arrayBuffer()),
		).join(" ");
	});

test("approval is off by default, scoped on the server and requires a real result", async () => {
	const found = await job();
	const input = request(found);
	vi.stubEnv("VITE_VISIT_APPROVAL", "0");
	expect((await as(north.engineer, () => call(prepareVisit, input))).status).toBe(400);
	vi.stubEnv("VITE_VISIT_APPROVAL", "1");
	expect((await as(north.customer, () => call(prepareVisit, input))).status).toBe(403);
	expect((await as(south.engineer, () => call(prepareVisit, input))).status).toBe(404);
	const blank = { ...input, result: " " };
	const review = await as(north.engineer, () => data(prepareVisit, blank));
	expect(review.blockers.some((blocker) => blocker.section === "result")).toBe(true);
	const result = await as(north.engineer, () =>
		call(completeVisit, {
			...blank,
			signoff: marks,
			revision: review.revision,
			operation: crypto.randomUUID(),
		}),
	);
	expect(result.status).toBe(400);
	expect(await value('select status from "order" where id=?', [input.id])).toBe("in_progress");
});

test("a change to public work or recipients requires new marks, a private note does not", async () => {
	const found = await job();
	const input = request(found);
	const read = () => as(north.engineer, () => data(prepareVisit, input));
	const before = await read();
	expect(before.blockers).toEqual([]);
	const submit = {
		...input,
		revision: before.revision,
		signoff: marks,
		operation: crypto.randomUUID(),
	};
	const send = (args: Parameters<typeof completeVisit>[0]) =>
		as(north.engineer, () => call(completeVisit, args));
	expect((await send({ ...submit, result: "Other work" })).status).toBe(400);
	expect((await send({ ...submit, recipients: ["elsewhere@example.org"] })).status).toBe(400);
	expect((await send({ ...submit, revision: "0".repeat(64) })).status).toBe(400);
	await rows(`update "order" set customer_remarks='New advice' where id=?`, [input.id]);
	expect((await send(submit)).status).toBe(400);
	expect(await value("select count(*) from order_signoff where order_id=?", [input.id])).toBe(0);
	expect(await value("select count(*) from order_approval where order_id=?", [input.id])).toBe(0);
	const revised = await read();
	expect(revised.unitIds.length).toBeGreaterThan(0);
	expect(revised.revision).not.toBe(before.revision);
	await rows(
		`insert into order_note (organization_id,order_id,text) values ('org-north',?,'PRIVATE NOTE')`,
		[input.id],
	);
	expect((await read()).revision).toBe(revised.revision);
	const confirmed = { ...submit, revision: revised.revision };
	const replies = await Promise.all([send(confirmed), send(confirmed)]);
	expect(
		replies.map((r) => r.status),
		JSON.stringify(replies),
	).toEqual([200, 200]);
	expect(replies.filter((r) => r.data?.replayed)).toHaveLength(1);
	expect(replies[0].data?.acceptedAt).toEqual(replies[1].data?.acceptedAt);
	expect((await send({ ...confirmed, result: "Different work" })).status).toBe(400);
	expect(await value("select count(*) from order_approval where order_id=?", [input.id])).toBe(1);
	// A site filter or equipment move must never surface a cut-down version
	// with the marks still attached.
	const forContact = (customerId: number, siteIds: number[] | null, unitIds: number[]) =>
		as(north.member, () =>
			approvedCopy(
				db,
				found,
				{
					audience: "customer",
					access: { contactId: 1, customer: { id: customerId, code: "", name: "" }, siteIds },
				},
				unitIds.map((id) => ({ id })),
			),
		);
	expect(await forContact(found.customerId, revised.siteIds, revised.unitIds)).toMatchObject({
		signerName: marks.signerName,
	});
	expect(await forContact(found.customerId, [], revised.unitIds)).toBe("restricted");
	expect(await forContact(found.customerId, revised.siteIds, [])).toBe("restricted");
	expect(await forContact(found.customerId + 1, null, revised.unitIds)).toBe("restricted");
	const stored = await pdf(input.id);
	expect(stored).toContain(input.result);
	expect(stored).toContain("New advice");
	expect(stored).not.toContain("PRIVATE NOTE");
	await rows(`update customer set name='A new company name' where id=?`, [input.customerId]);
	await rows(`update "order" set description='A new request' where id=?`, [input.id]);
	expect(await pdf(input.id)).toBe(stored);
	expect((await as(north.engineer, () => data(getMyOrder, found.number))).order.status).toBe(
		"completed",
	);
});

test("new travel and removal of a reviewed photo are refused even through older forms", async () => {
	const found = await job();
	const input = request(found);
	const read = () => as(north.engineer, () => data(prepareVisit, input));
	const before = await read();
	const id = await value<number>(
		`insert into order_photo(organization_id,order_id,position,object_key,content_type,size) values ('org-north',?,9,'review.png','image/png',24) returning id`,
		[found.id],
	);
	const send = (revision: string) =>
		as(north.engineer, () =>
			call(completeVisit, { ...input, revision, signoff: marks, operation: crypto.randomUUID() }),
		);
	expect((await send(before.revision)).status).toBe(400);
	const photographed = await read();
	expect(photographed.document.photos).toContain(id);
	await rows('update "order" set labor_hours=3 where id=?', [found.id]);
	expect((await send(photographed.revision)).status).toBe(400);
	expect((await send((await read()).revision)).status).toBe(200);
	for (const user of [north.engineer, north.member]) {
		const reply = await as(user, () =>
			submit(saveOrderTime, {
				orderId: String(found.id),
				day: "2026-12-24",
				workStart: "",
				workEnd: "",
				breakMinutes: 0,
				travelToMinutes: 20,
				distanceTo: 12,
			}),
		);
		expect(JSON.stringify(reply)).toContain("The customer signed");
	}
	const deletion = await as(north.member, () => submit(deletePhoto, { id: String(id) }));
	expect(JSON.stringify(deletion)).toContain("The customer signed");
	expect(await value("select count(*) from order_photo where id=?", [id])).toBe(1);
	expect(await value("select count(*) from order_time where order_id=?", [found.id])).toBe(0);
});

test("a contributor changing public facts during completion rolls back the status, marks and activity", async () => {
	const found = await job();
	const input = request(found);
	const read = () => as(north.engineer, () => data(prepareVisit, input));
	const send = (revision: string) =>
		as(north.engineer, () =>
			call(completeVisit, { ...input, revision, signoff: marks, operation: crypto.randomUUID() }),
		);
	const first = await read();
	const unit = first.unitIds[0];
	await rows("update equipment set name='North entrance' where id=?", [unit]);
	expect((await send(first.revision)).status).toBe(400);
	const moved = await read();
	expect(moved.revision).not.toBe(first.revision);
	await rows("update customer set name='Updated business' where id=?", [input.customerId]);
	expect((await send(moved.revision)).status).toBe(400);
	const fresh = await read();
	const counts = () =>
		rows(`select (select count(*) from activity) as logged,
		(select count(*) from stock_movement) as stock, (select count(*) from order_signoff) as signatures,
		(select count(*) from order_approval) as copies`);
	const before = await counts();
	await rows(`create trigger change_review after update of status on "order" when new.status='completed'
		begin update "order" set customer_remarks='Post-transition change' where id=new.id; end`);
	try {
		expect((await send(fresh.revision)).status).toBe(400);
		expect(await counts()).toEqual(before);
		expect((await read()).revision).toBe(fresh.revision);
	} finally {
		await rows("drop trigger change_review");
	}
	expect((await send(fresh.revision)).status).toBe(200);
});

test("changing a material quantity invalidates a prepared work order without touching the parent", async () => {
	const [found] = await rows<{ id: number; customerId: number; line: number }>(
		`select o.id,o.customer_id as customerId,l.id as line from "order" o
		join engineer e on e.id=o.engineer_id join user u on u.id=e.user_id join order_line l on l.order_id=o.id
		where o.organization_id='org-north' and u.email=? order by o.id,l.id limit 1`,
		[north.engineer.email],
	);
	await rows(`update "order" set status='in_progress' where id=?`, [found.id]);
	const input = request(found);
	const read = () => as(north.engineer, () => data(prepareVisit, input));
	const { revision } = await read();
	await rows("update order_line set quantity=quantity+1 where id=?", [found.line]);
	expect((await read()).revision).not.toBe(revision);
	const response = await as(north.engineer, () =>
		call(completeVisit, { ...input, revision, signoff: marks, operation: crypto.randomUUID() }),
	);
	expect(response.status).toBe(400);
	expect(await value("select count(*) from order_approval where order_id=?", [found.id])).toBe(0);
});

async function signedJob(tracked = false) {
	const number = "REVIEW-" + crypto.randomUUID();
	await rows(
		`insert into "order"(organization_id,customer_id,number,description,type,priority,status,engineer_id,labor_hours)
	select p.organization_id,p.customer_id,?,'Dock gate','repair','normal','in_progress',e.id,2
	from portal_contact p join engineer e on e.organization_id=p.organization_id join user u on e.user_id=u.id
	where p.organization_id='org-north' and p.email=? and u.email=?`,
		[number, north.customer.email, north.engineer.email],
	);
	const [found] = await rows<{ id: number; customerId: number }>(
		`select id,customer_id as customerId from "order" where number=?`,
		[number],
	);
	if (tracked)
		await rows(
			`insert into order_time(organization_id,order_id,worker_name,day,work_minutes) values ('org-north',?,'Installer','2026-03-05',120)`,
			[found.id],
		);
	const input = request(found);
	const review = await as(north.engineer, () => data(prepareVisit, input));
	await as(north.engineer, () =>
		data(completeVisit, {
			...input,
			signoff: marks,
			revision: review.revision,
			operation: crypto.randomUUID(),
		}),
	);
	const edit = {
		number,
		base: review.revision,
		previous: null,
		minutes: 105,
		reason: "Removed the lunch break",
		result: "Replaced both rollers.",
	};
	const original = await value("select document from order_approval where order_id=?", [found.id]);
	await as(north.member, () => data(proposeCorrection, edit));
	return { ...found, number, original, edit };
}

const readVersions = (number: string, who = north.customer) =>
	as(who, () => data(getVisitVersions, number));
async function signing(number: string, who = north.customer) {
	const pending = (await readVersions(number, who))!.pending!;
	return {
		number,
		revision: pending.revision,
		token: pending.token!,
		operation: crypto.randomUUID(),
		signature: drawn,
	};
}
const forApproval = async () =>
	as(north.customer, async () =>
		(await notificationTray("customer")).entries.filter((e) => e.category === "approval"),
	);

test("the office can replace or withdraw a correction, but cannot complete or invoice it", async () => {
	const { number, id, edit, original } = await signedJob();
	const first = await signing(number);
	expect(await forApproval()).toMatchObject([{ subject: { target: { label: number } } }]);
	expect(await value('select labor_hours from "order" where id=?', [id])).toBe(2);
	expect(await pdf(id)).toContain("Replaced the roller.");
	const invoice = () =>
		as(north.member, () =>
			db.transaction((tx) =>
				transitionOrder(tx, {
					verb: "invoice",
					orders: [{ number, id, status: "completed" }],
					note: "Invoice",
				}),
			),
		);
	await expect(invoice()).rejects.toThrow();
	for (const status of ["completed", "in_progress"] as const) {
		expect((await as(north.member, () => call(setOrderStatus, { id, status }))).status).toBe(400);
	}
	expect((await as(north.customer, () => call(proposeCorrection, edit))).status).toBe(403);
	expect((await as(north.member, () => call(proposeCorrection, edit))).status).toBe(400);
	await as(north.member, () =>
		data(proposeCorrection, { ...edit, minutes: 95, previous: first.revision }),
	);
	expect(await forApproval()).toHaveLength(1);
	expect((await as(north.customer, () => call(signInPortal, first))).status).toBe(400);
	const second = await signing(number);
	expect(
		(await as(north.member, () => call(cancelCorrection, { number, revision: first.revision })))
			.status,
	).toBe(400);
	await as(north.member, () => data(cancelCorrection, { number, revision: second.revision }));
	expect((await as(north.customer, () => call(signInPortal, second))).status).toBe(400);
	expect(await forApproval()).toEqual([]);
	expect(await value("select document from order_approval where order_id=?", [id])).toBe(original);
	expect((await readVersions(number, north.member))?.pending).toBeNull();
	await invoice();
	expect(await value('select status from "order" where id=?', [id])).toBe("invoiced");
});

test("only the current full contact signs, in their own name, with one durable receipt and separate marks", async () => {
	const { number, id, original } = await signedJob(true);
	const input = await signing(number);
	expect((await as(south.customer, () => call(getVisitVersions, number))).status).toBe(404);
	expect((await as(south.customer, () => call(signInPortal, input))).status).toBe(404);
	expect(
		(await as(north.engineer, () => call(signInPerson, { ...input, signerName: "On site" })))
			.status,
	).toBe(400);
	await rows("update portal_contact set all_sites=0 where email=?", [north.customer.email]);
	expect((await as(north.customer, () => call(getVisitVersions, number))).status).toBe(404);
	expect((await as(north.customer, () => call(signInPortal, input))).status).toBe(404);
	expect(await forApproval()).toEqual([]);
	await rows("update portal_contact set all_sites=1 where email=?", [north.customer.email]);
	const name = (await readVersions(number))?.pending?.signer;
	expect(name).toBeTruthy();
	const send = () => as(north.customer, () => data(signInPortal, input));
	expect((await send()).replayed).toBe(false);
	expect((await send()).replayed).toBe(true);
	expect(await forApproval()).toEqual([]);
	expect(await value('select labor_hours from "order" where id=?', [id])).toBe(1.75);
	expect(await value("select sum(correction_minutes) from order_time where order_id=?", [id])).toBe(
		-15,
	);
	const versions = await readVersions(number);
	expect(versions?.history).toHaveLength(1);
	expect(versions?.history[0]).toMatchObject(marks);
	const copies = await rows<{ document: string }>(
		"select document from order_approval where order_id=? order by id",
		[id],
	);
	expect(copies).toHaveLength(2);
	expect(copies[0].document).toBe(original);
	const copy = (await as(north.engineer, () => data(getMyOrder, number))).copy;
	expect(copy).toMatchObject({
		signerName: name,
		signature: drawn,
		engineerName: null,
		engineerSignature: null,
	});
	expect(await pdf(id)).toContain("Removed the lunch break");
	expect(await pdf(id)).toContain("->");
	expect(await pdf(id)).toContain("Replaced both rollers.");
});

test("reapproval on the phone uses a named customer mark and rolls back every change on failure", async () => {
	const { id, number } = await signedJob();
	const input = { ...(await signing(number, north.engineer)), signerName: "On site" };
	const send = () => as(north.engineer, () => data(signInPerson, input));
	await rows(
		`create trigger block_signature before insert on order_approval begin select raise(abort,'fail approval'); end`,
	);
	try {
		await expect(send()).rejects.toThrow();
		expect(await value('select labor_hours from "order" where id=?', [id])).toBe(2);
		expect(await value("select signer_name from order_signoff where order_id=?", [id])).toBe(
			marks.signerName,
		);
		expect((await readVersions(number))?.pending?.revision).toBe(input.revision);
	} finally {
		await rows("drop trigger block_signature");
	}
	expect((await send()).replayed).toBe(false);
	expect((await send()).replayed).toBe(true);
	expect(await value("select signer_name from order_signoff where order_id=?", [id])).toBe(
		"On site",
	);
	expect(await value("select count(*) from order_time where order_id=?", [id])).toBe(0);
	expect(await value("select count(*) from order_approval where order_id=?", [id])).toBe(2);
	expect(
		(await as(north.engineer, () => call(signInPerson, { ...input, signerName: "Changed" })))
			.status,
	).toBe(400);
});

test("a change to the contact name requires a new review, and disabling signing still allows withdrawal", async () => {
	const { number, id, original } = await signedJob();
	const mark = await signing(number);
	const [contact] = await rows<{ id: string; name: string }>(
		"select id,name from user where email=?",
		[north.customer.email],
	);
	try {
		await rows("update user set name='A new display name' where id=?", [contact.id]);
		expect((await as(north.customer, () => call(signInPortal, mark))).status).toBe(400);
		const latest = (await readVersions(number))?.pending;
		expect(latest?.signer).toBe("A new display name");
		expect(latest?.token).not.toBe(mark.token);
	} finally {
		await rows("update user set name=? where id=?", [contact.name, contact.id]);
	}
	vi.stubEnv("VITE_VISIT_APPROVAL", "0");
	expect((await readVersions(number))?.pending?.token).toBeNull();
	expect((await as(north.customer, () => call(signInPortal, mark))).status).toBe(400);
	expect((await readVersions(number, north.member))?.editor).toBeNull();
	await as(north.member, () => data(cancelCorrection, { number, revision: mark.revision }));
	expect(await value("select document from order_approval where order_id=?", [id])).toBe(original);
	expect(await value("select count(*) from order_correction where order_id=?", [id])).toBe(0);
});
