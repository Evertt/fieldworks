import { expect, test, vi } from "vite-plus/test";

import { signedMail } from "#lib/orders/server/index.ts";
import { db } from "#lib/server/db/index.ts";
import type { Mail } from "#lib/server/mail/index.ts";
import { getPortalOrder } from "#routes/(mobile)/(customer)/portal/customer.remote.ts";
import { getMyOrder, getMyWork } from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import { contactOf, engineerIdOf } from "#unit/lib/server/access/support.ts";
import {
	as,
	call,
	data,
	north,
	organizationId,
	rows,
	south,
	value,
} from "#unit/lib/server/harness/index.ts";
import { pdfTexts } from "#unit/pdf.test-support.ts";
import { freezeNow } from "#unit/temporal-support.ts";

const send = vi.hoisted(() => vi.fn<(mail: Mail) => Promise<boolean>>().mockResolvedValue(true));
vi.mock("#lib/server/mail/send.ts", () => ({ sendMail: send }));

test("an order without a meeting point never sends the crew to a guessed gate", async () => {
	const now = Temporal.Instant.from("2026-12-29T07:00Z");
	freezeNow(now);
	const org = organizationId("north");
	const number = "ATLAS-17";
	const lead = await engineerIdOf(north.engineer);
	const colleague = { ...north.engineer, email: "other.shift@north.harness.example" };
	const other = await engineerIdOf(colleague);
	const { id: contact, customerId } = await contactOf(north.customer);
	const site = await value<number>(
		`insert into customer_site(organization_id,customer_id,name,address,city,country,access_notes)
		 values (?,?,'Atlas','Teststraat 1','Ede','NL','Private gate') returning id`,
		[org, customerId],
	);
	await rows(`update "order" set scheduled_for=null where engineer_id=?`, [lead]);
	const id = await value<number>(
		`insert into "order"(organization_id,customer_id,number,description,type,priority,status,engineer_id,scheduled_for,scheduled_until)
		 values (?,?,?,'Repair','repair','normal','scheduled',?,?,?) returning id`,
		[
			org,
			customerId,
			number,
			lead,
			now.epochMilliseconds / 1000,
			now.epochMilliseconds / 1000 + 100000,
		],
	);
	const read = () => as(north.engineer, () => data(getMyOrder, number));
	const next = () => as(north.engineer, async () => (await data(getMyWork)).next);
	const lookup = () => call(getMyOrder, number);
	expect((await read()).arrival).toBeNull();
	expect(await next()).toBeNull();
	expect(await as(south.engineer, lookup)).toMatchObject({ status: 404 });
	expect(await as(colleague, lookup)).toMatchObject({ status: 404 });
	await rows(`update "order" set contact_name='Jo', contact_phone='' where id=?`, [id]);
	expect((await read()).arrival).toBeNull();
	await rows(`update "order" set contact_name=null, contact_phone=null where id=?`, [id]);
	const first = await value<number>("select id from equipment where customer_id=? limit 1", [
		customerId,
	]);
	const second = await value<number>(
		`insert into equipment(organization_id,customer_id,site_id,category_id,serial_number,model,manufacturer,status,installed_at,warranty_until,qr_token)
		 select organization_id,customer_id,?,category_id,'SYN-17',model,manufacturer,status,installed_at,warranty_until,'SYN-17' from equipment where id=? returning id`,
		[site, first],
	);
	for (const [position, unit] of [first, second].entries())
		await rows(
			"insert into order_unit(organization_id,order_id,customer_id,equipment_id,position) values(?,?,?,?,?)",
			[org, id, customerId, unit, position],
		);
	expect((await read()).arrival?.place).toBeFalsy();
	expect(await next()).toBeNull();
	await rows(
		"insert into order_site(organization_id,order_id,customer_id,site_id) values(?,?,?,?)",
		[org, id, customerId, site],
	);
	await rows(`update "order" set planning_remarks='Private dispatch' where id=?`, [id]);
	const { order, arrival } = await read();
	expect(arrival).toMatchObject({
		place: { name: "Atlas", detail: "Private gate", url: expect.stringContaining("Teststraat") },
		contact: { name: order.customer.contactName, phone: order.customer.phone },
		planning: "Private dispatch",
		finding: null,
	});
	expect(await next()).toEqual({ id, url: arrival?.place?.url });
	await rows("insert into order_colleague(organization_id,order_id,engineer_id) values(?,?,?)", [
		org,
		id,
		other,
	]);
	await rows(
		"insert into order_worker_days(organization_id,order_id,engineer_id,from_day,until_day) values(?,?,?,1,1)",
		[org, id, other],
	);
	expect((await as(colleague, () => data(getMyOrder, number))).arrival).toEqual(arrival);
	await rows("update portal_contact set all_sites=0 where id=?", [contact]);
	await rows(
		"insert into portal_contact_site(organization_id,contact_id,customer_id,site_id) values(?,?,?,?)",
		[org, contact, customerId, site],
	);
	expect(await as(north.customer, lookup)).toMatchObject({ status: 403 });
	const portal = await as(north.customer, () => data(getPortalOrder, number));
	await rows(`update "order" set status='completed' where id=?`, [id]);
	expect((await read()).arrival).toBeNull();
	expect(portal).not.toHaveProperty("arrival");
	expect(JSON.stringify(portal)).not.toContain("Private");
	// A full-site contact receives the attached PDF. Capture the whole message locally.
	await rows("update portal_contact set all_sites=1 where id=?", [contact]);
	await as(north.engineer, () =>
		db.transaction((tx) =>
			signedMail(tx, { id, mailCustomer: false, recipients: [north.customer.email] }),
		),
	);
	expect(send).toHaveBeenCalledOnce();
	const { attachments, ...message } = send.mock.calls[0][0];
	expect(JSON.stringify(message)).not.toContain("Private");
	const text = pdfTexts(attachments![0].content).join(" ");
	expect(text).toContain(number);
	expect(text).not.toContain("Private");
});
