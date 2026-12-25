import * as v from "valibot";

import { isDoneOrder } from "#lib/models.ts";
import { email, id, textMax } from "#lib/schema.ts";
import { viewer } from "#lib/server/access/viewer.ts";
import { idInTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { customer, order } from "#lib/server/db/schema.ts";
import { mailAfterCommit, mailLink } from "#lib/server/mail/index.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";

export const signedMailFields = {
	id: id(),
	mailCustomer: v.optional(v.boolean(), false),
	recipients: v.optional(
		v.pipe(
			v.string(),
			textMax(1000),
			v.transform((value) =>
				value
					.split(/[,;]+/)
					.map((s) => s.trim())
					.filter(Boolean),
			),
			v.array(email()),
			v.maxLength(10, m.validation_email_invalid),
		),
		"",
	),
};

/**
 * Mails the work order of the done order `id` to `recipients`, and to the customer's address, once
 * `tx` has committed: as a PDF, which needs no account, with a link to the order in the portal for
 * who has one (the portal checks membership and site access on every visit). Answers what says
 * whether all of it went out (`mailAfterCommit()`).
 */
export async function signedMail(
	tx: Transaction,
	id: number,
	mailCustomer: boolean,
	recipients: string[],
) {
	const job = orNotFound(
		await tx
			.select({ number: order.number, status: order.status, address: customer.email })
			.from(order)
			.innerJoin(...tenantJoin(customer, order.customerId))
			.where(idInTenant(order, id)),
		m.orders_not_found_plain(),
	);
	if (!isDoneOrder(job.status)) throw new Refused(m.orders_mail_not_done());
	const to = new Set(recipients);
	if (mailCustomer) {
		const address = v.safeParse(email(), job.address);
		if (!address.success) throw new Refused(m.validation_email_invalid());
		to.add(address.output);
	}
	if (!to.size) throw new Refused(m.orders_mail_choose());
	const link = mailLink("/portal/orders/" + encodeURIComponent(job.number));
	const subject = m.orders_mail_subject({ number: job.number });
	const text = m.orders_mail_body() + "\n\n" + link;
	const reader = await viewer();
	return mailAfterCommit(async () => {
		// Only loaded when it's used: it brings what makes PDFs.
		const { workOrderPdf } = await import("./work-order-pdf.ts");
		const pdf = await workOrderPdf(id, reader);
		if (!pdf) throw new Error(`No work order to mail of order ${job.number}`);
		const attachments = [
			{ filename: `${pdf.number}.pdf`, contentType: "application/pdf", content: pdf.bytes },
		];
		return [...to].map((recipient) => ({ to: recipient, subject, text, attachments }));
	});
}

/** Mails the work order again, or one the office completed. Answers whether it went out to everyone. */
export async function resendWorkOrder(id: number, mailCustomer: boolean, recipients: string[]) {
	const delivered = await db.transaction((tx) => signedMail(tx, id, mailCustomer, recipients));
	return delivered();
}
