import { beforeAll, expect, test, vi } from "vite-plus/test";

import { getPortalUnitTimeline } from "#lib/equipment/timeline/timeline.remote.ts";
import { resendSigned } from "#lib/orders/detail/resend.remote.ts";
import { getOrderDocuments } from "#lib/orders/documents/documents.remote.ts";
import { photoFacts } from "#lib/orders/index.ts";
import { getOrder } from "#lib/orders/remotes.ts";
import type { Mail } from "#lib/server/mail/index.ts";
import {
	getPortalOrder,
	getPortalOrders,
} from "#routes/(mobile)/(customer)/portal/customer.remote.ts";
import {
	getPortalSite,
	getPortalSiteReport,
} from "#routes/(mobile)/(customer)/portal/sites/sites.remote.ts";
import {
	completeWork,
	getMyOrder,
	saveWorkPerformed,
} from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import { prepareServiceReport } from "#routes/(mobile)/(engineer)/my/work-draft.remote.ts";
import { GET as documentFile } from "#routes/documents/order/[id]/+server.ts";
import { GET as photo } from "#routes/photos/[id]/+server.ts";
import { GET as pdf } from "#routes/work-orders/[id]/+server.ts";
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
} from "#unit/lib/server/harness/index.ts";
import { pdfTexts } from "#unit/pdf.test-support.ts";
import { drawn } from "#unit/signature.test-support.ts";

const sent = vi.hoisted(() => [] as Mail[]);
vi.mock("#lib/server/mail/send.ts", () => ({
	sendMail: async (mail: Mail) => {
		sent.push(mail);
		return true;
	},
}));
vi.mock("#lib/server/files/photos.ts", () => {
	const store = () => ({ get: async (key: string) => new TextEncoder().encode(key) });
	return { photoStore: store, documentStore: store };
});

const number = "ORD-SITES";
const report = "D-18 rollers replaced";
const limited = north.customer;
const full = { ...shltr.customer, organization: limited.organization };
const unknown = "visitor@example.org";
const recipients = [limited.email, full.email, unknown].join(",");
let id: number, customerId: number, first: number, second: number, documentId: number;
let photos: number[];
const scoped: number[] = [];
let internal: number;

beforeAll(async () => {
	const units = await rows<{
		id: number;
		site: number;
		customer: number;
	}>(`select id,site_id site,customer_id customer from equipment
		where customer_id=(select customer_id from equipment where organization_id='org-north'
		group by customer_id having count(distinct site_id)>1 order by customer_id limit 1)
		group by site_id order by site_id limit 2`);
	customerId = units[0].customer;
	[first, second] = units.map((u) => u.site);
	await rows(
		`update portal_contact set customer_id=?,all_sites=0 where email=? and organization_id='org-north'`,
		[customerId, limited.email],
	);
	await rows(
		`insert into portal_contact_site(organization_id,contact_id,customer_id,site_id)
		select organization_id,id,customer_id,? from portal_contact where email=? and organization_id='org-north'`,
		[first, limited.email],
	);
	await rows(
		`insert into member(id,organization_id,user_id,role,created_at)
		select 'full-reader','org-north',id,'customer',1 from user where email=?`,
		[full.email],
	);
	await rows(
		`insert into portal_contact(organization_id,customer_id,email,user_id,all_sites)
		select 'org-north',?,email,id,1 from user where email=?`,
		[customerId, full.email],
	);
	id = await value<number>(
		`insert into "order"(organization_id,number,customer_id,engineer_id,type,status,priority,description,customer_remarks,labor_hours)
		select 'org-north',?,?,e.id,'repair','in_progress','normal','D-18 request','D-18 advice',3.5
		from engineer e join user u on u.id=e.user_id where u.email=? and e.organization_id='org-north' returning id`,
		[number, customerId, north.engineer.email],
	);
	await rows(
		`insert into order_request(organization_id,order_id,reporter_name,via) values('org-north',?,'On site','field')`,
		[id],
	);
	await rows(
		`insert into activity(organization_id,user_name,action,subject_type,subject_id,subject_label)
		values('org-north','','created','order',?,?)`,
		[String(id), number],
	);
	photos = [];
	for (const [i, unit] of units.entries()) {
		const door = "D-" + (17 + i);
		await rows(`update equipment set serial_number=?,name=? where id=?`, [
			door,
			door + " roller",
			unit.id,
		]);
		await rows(
			`insert into order_unit(organization_id,order_id,customer_id,equipment_id,position) values('org-north',?,?,?,?)`,
			[id, customerId, unit.id, i],
		);
		photos.push(
			await value<number>(
				`insert into order_photo(organization_id,order_id,position,object_key,content_type,size)
			values('org-north',?,?,?,'image/png',4) returning id`,
				[id, i, door],
			),
		);
		const photoId = await value<number>(
			`insert into order_photo(organization_id,order_id,position,object_key,content_type,size,scope,caption,phase)
            values('org-north',?,?,?,'image/png',4,'unit',?,'before') returning id`,
			[id, i + 2, door + " evidence", door + " wheel"],
		);
		scoped.push(photoId);
		await rows(
			`insert into order_photo_unit(organization_id,photo_id,order_id,equipment_id,site_id)
            values('org-north',?,?,?,?)`,
			[photoId, id, unit.id, unit.site],
		);
	}
	internal = await value<number>(
		`insert into order_photo(organization_id,order_id,position,object_key,content_type,size,scope,caption)
        values('org-north',?,4,'internal','image/png',4,'internal','Private photograph') returning id`,
		[id],
	);
	documentId = await value<number>(
		`insert into order_document(organization_id,order_id,title,customer_visible,object_key,content_type,size,filename)
		values('org-north',?,'D-18 plan',1,'D-18','application/pdf',4,'D-18.pdf') returning id`,
		[id],
	);
	await rows(
		`insert into order_note(organization_id, order_id, text) values('org-north',?,'Private notes')`,
		[id],
	);
	await rows("update customer_site set access_notes='PRIVATE-PIN' where id=?", [first]);
	await rows(
		"insert into order_message(organization_id,order_id,author,field,text) values('org-north',?,'Test',1,'PRIVATE-CHAT')",
		[id],
	);
	const revised = await as(north.engineer, async () => {
		const { noteOwner, workRevision, reportTools } = await data(getMyOrder, number);
		expect(reportTools).toBeUndefined();
		expect(await call(prepareServiceReport, { id, customerId, owner: noteOwner })).toMatchObject({
			status: 400,
		});
		return submit(saveWorkPerformed, {
			id: String(id),
			customerId: String(customerId),
			owner: noteOwner,
			revision: String(workRevision),
			text: report,
		});
	});
	expect(revised.status).toBe(200);
	expect((await as(full, () => data(getPortalOrder, number))).workPerformed).toBeNull();
	const open = await as(limited, () => data(getPortalSite, String(first)));
	expect(open.open.find((o) => o.number === number)?.description).toContain("other sites");
	const field = await as(north.engineer, () => data(getMyOrder, number));
	expect(field.internalPhotos.map((p) => p.id)).toEqual([internal]);
	expect(field.photos.map((p) => p.id)).toEqual([...photos, ...scoped]);
	const finish = (reviewedPhotos?: string) =>
		as(north.engineer, () =>
			submit(completeWork, {
				reviewedPhotos,
				id: String(id),
				customerId: String(customerId),
				reviewedWork: String(revised.data),
				signerName: "On site",
				signature: drawn,
				engineerSignature: drawn,
				recipients,
			}),
		);
	expect((await finish()).status).toBe(400);
	const reviewed = photoFacts(field.photos);
	await rows("update order_photo set caption='Changed' where id=?", [scoped[0]]);
	expect(await finish(reviewed)).toMatchObject({
		status: 400,
		issues: [{ name: "reviewedPhotos" }],
	});
	await rows("update order_photo set caption='D-17 wheel',phase='after' where id=?", [scoped[0]]);
	expect(await finish(reviewed)).toMatchObject({ status: 200, data: true });
});
const file = (get: typeof photo, key: number) => get({ params: { id: String(key) } } as never);

test("only whole-order readers can fetch either untagged photo or the shared order document", async () => {
	for (const [get, key] of [
		...photos.map((key) => [photo, key] as const),
		[documentFile, documentId] as const,
	]) {
		for (const actor of [limited, south.owner])
			await expect(as(actor, () => file(get, key))).rejects.toMatchObject({ status: 404 });
		const response = await as(full, () => file(get, key));
		expect(response.headers.get("cache-control")).toContain("no-store");
		expect(await response.text()).toBe(key === photos[0] ? "D-17" : "D-18");
	}
});

test("a unit photo has one audience across the gallery, preview and original", async () => {
	for (const actor of [full, limited]) {
		await expect(as(actor, () => file(photo, internal))).rejects.toMatchObject({ status: 404 });
		expect(await (await as(actor, () => file(photo, scoped[0]))).text()).toBe("D-17 evidence");
	}
	await expect(as(limited, () => file(photo, scoped[1]))).rejects.toMatchObject({ status: 404 });
	await expect(as(south.owner, () => file(photo, scoped[0]))).rejects.toMatchObject({
		status: 404,
	});
	expect(await (await as(full, () => file(photo, scoped[1]))).text()).toBe("D-18 evidence");
	expect(await (await as(north.engineer, () => file(photo, internal))).text()).toBe("internal");
});

test("the list, order, gallery, timeline, documents and actual PDF agree about both sites", async () => {
	for (const actor of [limited, full]) {
		await as(actor, async () => {
			const detail = await data(getPortalOrder, number);
			const list = (await data(getPortalOrders)).find((o) => o.number === number);
			const timeline = await data(getPortalUnitTimeline, { serial: "D-17" });
			const siteReport = await data(getPortalSiteReport, { id: String(first) });
			const reported = siteReport.orders.find((o) => o.number === number);
			expect(reported).toBeDefined();
			const { documents } = await data(getOrderDocuments, number);
			const response = await file(pdf, id);
			const printed = pdfTexts(new Uint8Array(await response.arrayBuffer())).join(" ");
			const whole = actor === full;
			expect(detail.workPerformed).toBe(whole ? report : null);
			expect(detail).not.toHaveProperty("workRevision");
			expect(printed.split(report)).toHaveLength(whole ? 2 : 1);
			expect(printed.includes("Work performed")).toBe(whole);
			expect(detail.order.photos.map((p) => p.id)).toEqual(
				whole ? [...photos, ...scoped] : [scoped[0]],
			);
			expect(detail.order.photos.find((p) => p.id === scoped[0])).not.toHaveProperty("phase");
			expect(printed).toContain("D-17 wheel");
			expect(printed.includes("D-18 wheel")).toBe(whole);
			expect(printed).not.toContain("Private photograph");
			expect(JSON.stringify(timeline)).not.toContain("/photos/" + scoped[1]);
			expect(documents.map((d) => d.id)).toEqual(whole ? [documentId] : []);
			for (const output of [
				JSON.stringify(detail),
				JSON.stringify(list),
				JSON.stringify(timeline),
				JSON.stringify(reported),
				printed,
			]) {
				expect(output).not.toContain("Private notes");
				expect(output).not.toMatch(/PRIVATE-PIN|PRIVATE-CHAT/);
				if (whole) expect(output).toContain("D-18 request");
				else expect(output).not.toContain("D-18");
			}
			expect(printed).toContain("D-17 roller");
			expect(printed.includes("D-18 roller")).toBe(whole);
			expect(printed.includes("D-18 advice")).toBe(whole);
			expect(printed.includes("Photo 2")).toBe(whole);
			expect(printed.includes("3 hrs 30 mins")).toBe(whole);
			expect(printed).toContain("On site");
			expect(JSON.stringify(timeline).includes("/photos/" + photos[1])).toBe(whole);
		});
	}
});

test("moving a unit after signing withholds its photo and caption from fresh downloads", async () => {
	const move = (site: number) =>
		rows(
			"update equipment set site_id=? where serial_number='D-17' and organization_id='org-north'",
			[site],
		);
	await move(second);
	try {
		await expect(as(full, () => file(photo, scoped[0]))).rejects.toMatchObject({ status: 404 });
		const portal = await as(full, () => data(getPortalOrder, number));
		expect(portal.order.photos.map((p) => p.id)).not.toContain(scoped[0]);
		const response = await as(full, () => file(pdf, id));
		expect(pdfTexts(new Uint8Array(await response.arrayBuffer())).join(" ")).not.toContain(
			"D-17 wheel",
		);
		const field = await as(north.engineer, () => data(getMyOrder, number));
		expect(field.internalPhotos.find((p) => p.id === scoped[0])?.caption).toBe("D-17 wheel");
	} finally {
		await move(first);
	}
});

const resend = async (to = recipients, orderNumber = number) => {
	const { order } = await as(north.member, () => data(getOrder, orderNumber));
	const version = String(order.version);
	expect(
		await as(north.member, () =>
			submit(resendSigned, { id: String(order.id), version, recipients: to }),
		),
	).toMatchObject({ status: 200, data: true });
};

test("mixed completion and resend attach a full PDF only for a verified reader, checked again each time", async () => {
	await resend();
	for (const to of [limited.email, unknown, full.email]) {
		const mails = sent.filter((m) => m.to === to);
		expect(mails).toHaveLength(2);
		for (const mail of mails) {
			expect(mail.text).toContain("/portal/orders/" + number);
			if (to === full.email) {
				const text = pdfTexts(mail.attachments![0].content).join(" ");
				expect(text.split(report)).toHaveLength(2);
				expect(text).toContain("D-17 roller");
				expect(text).toContain("D-18 advice");
				expect(text).not.toContain("Private notes");
				expect(text).toContain("D-18 wheel");
				expect(text).not.toContain("Private photograph");
			} else {
				expect(mail.attachments).toBeUndefined();
				expect(mail.text).not.toContain("D-18");
				expect(mail.text).not.toContain("attached");
			}
		}
	}
	await rows(`delete from member where id='full-reader'`);
	await rows(
		`insert into portal_contact_site(organization_id,contact_id,customer_id,site_id)
		select organization_id,id,customer_id,? from portal_contact where email=? and organization_id='org-north'`,
		[second, limited.email],
	);
	await resend();
	expect(sent.findLast((m) => m.to === full.email)?.attachments).toBeUndefined();
	expect(sent.findLast((m) => m.to === limited.email)?.attachments).toHaveLength(1);
});

test("pending invitations preserve ordinary single-site mail without bypassing a known site restriction", async () => {
	const pending = "pending@example.org";
	const other = "other@example.org";
	await rows(
		`insert into portal_contact(organization_id,customer_id,email,invitation_id,all_sites)
	values('org-north',?,?,'invite-all',1),('org-north',?,?,'invite-other',0)`,
		[customerId, pending, customerId, other],
	);
	await rows(
		`insert into portal_contact_site(organization_id,contact_id,customer_id,site_id)
		select organization_id,id,customer_id,? from portal_contact where email=? and organization_id='org-north'`,
		[second, other],
	);
	const visit = "ORD-MEETING";
	const visitId = await value<number>(
		`insert into "order"(organization_id,number,customer_id,type,status,priority,description)
		values('org-north',?,?,'repair','completed','normal','D-17 only') returning id`,
		[visit, customerId],
	);
	await rows(
		`insert into order_unit(organization_id,order_id,customer_id,equipment_id,position)
		select organization_id,?,customer_id,equipment_id,0 from order_unit where order_id=? and position=0`,
		[visitId, id],
	);
	const send = async () => {
		await resend([pending, other].join(","), visit);
		expect(sent.findLast((m) => m.to === other)?.attachments).toBeUndefined();
		return sent.findLast((m) => m.to === pending)?.attachments;
	};
	expect(await send()).toHaveLength(1);
	await rows(
		`insert into order_site(organization_id,order_id,customer_id,site_id) values('org-north',?,?,?)`,
		[visitId, customerId, second],
	);
	expect(await send()).toBeUndefined();
});
