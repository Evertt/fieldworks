import { ORIGIN } from "$app/env/private";
import { getRequestEvent } from "$app/server";
import { and, eq } from "drizzle-orm";
import * as v from "valibot";

import { email, id, textMax } from "#lib/schema.ts";
import { idInTenant, tenantJoin, sameTenant } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { customer, order, orderSignoff } from "#lib/server/db/schema.ts";
import { afterCommit } from "#lib/server/db/serialize.ts";
import { sendMail } from "#lib/server/mail/index.ts";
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

/** A link conveys no authority. The portal checks membership and site access on every visit. */
export async function signedMail(
	tx: Transaction,
	id: number,
	mailCustomer: boolean,
	recipients: string[],
) {
	const job = orNotFound(
		await tx
			.select({ number: order.number, address: customer.email })
			.from(order)
			.innerJoin(...tenantJoin(customer, order.customerId))
			.innerJoin(
				orderSignoff,
				and(eq(orderSignoff.orderId, order.id), sameTenant(orderSignoff, order)),
			)
			.where(idInTenant(order, id)),
		m.orders_not_found_plain(),
	);
	const to = new Set(recipients);
	if (mailCustomer) {
		const address = v.safeParse(email(), job.address);
		if (!address.success) throw new Refused(m.validation_email_invalid());
		to.add(address.output);
	}
	if (!to.size) throw new Refused(m.orders_mail_choose());
	const link = new URL(
		"/portal/orders/" + encodeURIComponent(job.number),
		ORIGIN || getRequestEvent().url.origin,
	);
	const subject = m.orders_mail_subject();
	const text = m.orders_mail_body() + "\n\n" + link.href;
	for (const recipient of to) afterCommit(() => sendMail({ to: recipient, subject, text }));
}

export function resendWorkOrder(id: number, mailCustomer: boolean, recipients: string[]) {
	return db.transaction((tx) => signedMail(tx, id, mailCustomer, recipients));
}
