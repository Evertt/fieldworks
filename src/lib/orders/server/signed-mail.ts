import * as v from "valibot";

import { isDoneOrder } from "#lib/models.ts";
import { email, hiddenInt, id, textMax } from "#lib/schema.ts";
import { viewer } from "#lib/server/access/viewer.ts";
import { outdated, refuseIfChanged } from "#lib/server/activity/version.ts";
import { idInTenant, orderMailReaders, tenantJoin } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { customer, order } from "#lib/server/db/schema.ts";
import { mailAfterCommit, mailLink } from "#lib/server/mail/index.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";

import { readWorkOrder } from "./work-order.ts";

export const signedMailFields = {
	id: id(),
	mailCustomer: v.optional(v.boolean(), false),
	/**
	 * The customer the form showed, and their address: nothing is attached for anyone else's order.
	 * Apps from before the attachment send neither.
	 */
	customerId: v.optional(hiddenInt()),
	address: v.optional(v.string()),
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
			// A single text input owns every address. An issue at recipients[0]
			// has no field to display it and leaves the sender guessing.
			v.rawTransform(({ dataset, addIssue, NEVER }) => {
				const parsed = v.safeParse(v.array(email()), dataset.value);
				if (parsed.success) return parsed.output;
				addIssue({ message: m.validation_email_invalid });
				return NEVER;
			}),
			v.maxLength(10, m.validation_email_invalid),
		),
		"",
	),
};

/** Whom to mail the work order of an order to, as a form with `signedMailFields` has it. */
export interface SignedMail {
	id: number;
	mailCustomer: boolean;
	customerId?: number;
	address?: string;
	recipients: string[];
}

/**
 * Mails the work order of the done order `id` to `recipients`, and to the customer's address, once
 * `tx` has committed: as a PDF, which needs no account, with a link to the order in the portal for
 * who has one (the portal checks membership and site access on every visit). Without `attach` only
 * the link: for a sender who was told that everyone needs access. Refused when the order is another
 * customer's by now, or has another address, than the sender saw. Answers what says whether all of
 * it went out (`mailAfterCommit()`). Only verified readers of all sites receive a multi-site PDF.
 */
export async function signedMail(
	tx: Transaction,
	{ id, mailCustomer, customerId, address: shown, recipients }: SignedMail,
	attach = true,
) {
	const job = orNotFound(
		await tx
			.select({
				id: order.id,
				number: order.number,
				status: order.status,
				customerId: order.customerId,
				address: customer.email,
			})
			.from(order)
			.innerJoin(...tenantJoin(customer, order.customerId))
			.where(idInTenant(order, id)),
		m.orders_not_found_plain(),
	);
	if (!isDoneOrder(job.status)) throw new Refused(m.orders_mail_not_done());
	// Also for the other recipients: they were chosen for the customer the sender saw.
	if (customerId !== undefined && customerId !== job.customerId)
		throw outdated(m.common_save_changed());
	const to = new Set(recipients);
	if (mailCustomer) {
		// The attachment can't be taken back: only to the address whoever sends it saw.
		if (shown !== undefined && shown !== job.address) throw outdated(m.common_save_changed());
		const address = v.safeParse(email(), job.address);
		if (!address.success) throw new Refused(m.validation_email_invalid());
		to.add(address.output);
	}
	if (!to.size) throw new Refused(m.orders_mail_choose());
	const link = mailLink("/portal/orders/" + encodeURIComponent(job.number));
	const subject = m.orders_mail_subject({ number: job.number });
	const addresses = [...to];
	const readers = attach ? await orderMailReaders(tx, job, addresses) : new Set<string>();
	const linkOnly = addresses
		.filter((recipient) => !readers.has(recipient))
		.map((recipient) => ({
			to: recipient,
			subject,
			text: m.orders_mail_body_link() + "\n\n" + link,
		}));
	if (!readers.size) return mailAfterCommit(linkOnly);
	const text = m.orders_mail_body() + "\n\n" + link;
	const sender = await viewer();
	// Read with the addresses, so what goes out is the order that was theirs; drawn after the commit.
	const found = orNotFound(await readWorkOrder(id, sender, tx), m.orders_not_found_plain());
	return mailAfterCommit(async () => {
		// Only loaded when it's used: it brings what makes PDFs.
		const { workOrderPdf } = await import("./work-order-pdf.ts");
		const content = await workOrderPdf(found);
		const attachments = [
			{ filename: `${job.number}.pdf`, contentType: "application/pdf", content },
		];
		return [
			...linkOnly,
			...Array.from(readers, (recipient) => ({ to: recipient, subject, text, attachments })),
		];
	});
}

/** Mails the work order again, or one the office completed. Answers whether it went out to everyone. */
export async function resendWorkOrder(mail: SignedMail, version: number) {
	const delivered = await db.transaction(async (tx) => {
		await refuseIfChanged(tx, { type: "order", id: mail.id }, version);
		return signedMail(tx, mail);
	});
	return delivered();
}
