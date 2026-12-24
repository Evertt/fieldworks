import { test, expect, vi } from "vite-plus/test";

import { sendInvoice, getSharedInvoice, getSharedInvoices } from "#modules/invoices/mail.remote.ts";
import {
	as,
	north,
	south,
	organizationId,
	call,
	data,
	submit,
	rows,
	value,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";
const send = vi.hoisted(() => vi.fn(async () => true));
vi.mock("#lib/server/mail/send.ts", () => ({ sendMail: send }));
test("publish only an issued invoice after mail succeeds, to the full billing contact alone", async () => {
	const tenant = organizationId("north");
	const owner = await value<number>(
		"select customer_id from portal_contact where organization_id=? and email=?",
		[tenant, north.customer.email],
	);
	await rows("update customer set email=? where id=?", [north.customer.email, owner]);
	await rows("update portal_contact set all_sites=1 where organization_id=? and email=?", [
		tenant,
		north.customer.email,
	]);
	const id = await value<number>(
		"insert into invoice (organization_id,customer_id,number,status,payment_term_days,vat_rate) values (?,?,'MAIL-1','draft',30,21) returning id",
		[tenant, owner],
	);
	const input = { id: String(id) };
	const issue = () => as(north.member, () => submit(sendInvoice, input));
	const read = () => as(north.customer, () => call(getSharedInvoice, id));
	expect((await issue()).status).toBe(400);
	expect(send).not.toHaveBeenCalled();
	await rows(
		"update invoice set status='sent',issued_on='2026-03-01',due_on='2026-03-31' where id=?",
		[id],
	);
	expect((await as(south.owner, () => submit(sendInvoice, input))).status).toBe(404);
	send.mockRejectedValueOnce(new Error("offline"));
	expect((await issue()).status).toBe(400);
	// No mail server.
	send.mockResolvedValueOnce(false);
	expect((await issue()).status).toBe(400);
	expect((await read()).status).toBe(404);
	expect((await issue()).status).toBe(200);
	expect(send).toHaveBeenLastCalledWith(
		expect.objectContaining({
			to: north.customer.email,
			text: expect.stringContaining("/invoices/portal/" + id),
		}),
	);
	expect((await read()).data).toMatchObject({ number: "MAIL-1" });
	expect(
		(await as(north.customer, () => data(getSharedInvoices))).some((item) => item.id === id),
	).toBe(true);
	expect((await issue()).status).toBe(200);
	expect(
		await value(
			"select count(*) from activity where subject_type='invoice' and subject_id=? and action in ('sent','resent')",
			[String(id)],
		),
	).toBe(2);
	await withoutModule("north", "invoices", async () => expect((await read()).status).toBe(404));
	await rows("update portal_contact set all_sites=0 where customer_id=?", [owner]);
	expect((await read()).status).toBe(404);
	expect((await issue()).status).toBe(400);
	await rows("update portal_contact set all_sites=1 where customer_id=?", [owner]);
	await rows("update invoice set status='void' where id=?", [id]);
	expect((await read()).status).toBe(404);
});
