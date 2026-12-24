import { ORIGIN } from "$app/env/private";
import { getRequestEvent } from "$app/server";
import { and, desc, eq, or, sql } from "drizzle-orm";
import * as v from "valibot";

import { currentDay } from "#lib/dates.ts";
import { email } from "#lib/schema.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import {
	fullPortalRecipient,
	currentUser,
	currentCustomer,
	currentTenant,
	idInTenant,
	ofCustomer,
} from "#lib/server/auth/index.ts";
import { db, type Runner } from "#lib/server/db/index.ts";
import { customer } from "#lib/server/db/schema.ts";
import { sendMail } from "#lib/server/mail/index.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";

import { invoiceState, invoiceTotals } from "../invoice.ts";
import { invoiceSubject } from "./invoices.ts";
import { invoice } from "./schema.ts";

const issued = or(eq(invoice.status, "sent"), eq(invoice.status, "paid"));
async function recipient(runner: Runner, id: number) {
	const row = orNotFound(
		await runner.query.invoice.findFirst({
			where: idInTenant(invoice, id),
			with: { customer: { columns: { email: true } } },
		}),
		m.invoices_not_found(),
	);
	const parsed = v.safeParse(email(), row.customer.email);
	if (!parsed.success || !(row.status === "sent" || row.status === "paid"))
		throw new Refused(m.invoices_email_unavailable());
	const contact = await fullPortalRecipient(runner, row.customerId, parsed.output);
	if (!contact) throw new Refused(m.invoices_email_unavailable());
	return { row, to: parsed.output };
}

/** Send outside the transaction. Only publish after delivery succeeds and eligibility still holds. */
export async function emailInvoice(id: number) {
	const { row, to } = await recipient(db, id);
	const link = new URL("/invoices/portal/" + id, ORIGIN || getRequestEvent().url.origin);
	const company = currentTenant().name;
	const text = m.invoices_email_body({ company, number: row.number }) + "\n\n" + link.href;
	try {
		await sendMail(
			{ to, subject: m.invoices_pdf_heading() + " " + row.number, text },
			{ requireTransport: true },
		);
	} catch {
		throw new Refused(m.invoices_email_failed());
	}
	await db.transaction(async (tx) => {
		const ready = await recipient(tx, id);
		if (to !== ready.to) throw new Refused(m.invoices_email_unavailable());
		await tx.update(invoice).set({ emailedTo: to }).where(idInTenant(invoice, id));
		await recordActivity(tx, {
			action: ready.row.emailedTo === to ? "resent" : "sent",
			subject: invoiceSubject(row),
			note: to,
		});
	});
	return row;
}

async function shared() {
	const access = await currentCustomer();
	if (access.siteIds !== null) return sql`0`;
	const address = currentUser().email.toLowerCase();
	const client = await db.query.customer.findFirst({
		columns: { email: true },
		where: idInTenant(customer, access.customer.id),
	});
	if (client?.email.trim().toLowerCase() !== address) return sql`0`;
	return and(ofCustomer(access, invoice), issued, eq(invoice.emailedTo, address));
}
export async function sharedInvoices() {
	return db
		.select({ id: invoice.id, number: invoice.number, issuedOn: invoice.issuedOn })
		.from(invoice)
		.where(await shared())
		.orderBy(desc(invoice.id));
}
export async function sharedInvoice(id: number) {
	const row = orNotFound(
		await db.query.invoice.findFirst({
			where: and(await shared(), idInTenant(invoice, id)),
			columns: {
				number: true,
				status: true,
				vatRate: true,
				issuedOn: true,
				dueOn: true,
				paidOn: true,
				paymentTermDays: true,
				notes: true,
			},
			with: {
				customer: {
					columns: {
						code: true,
						name: true,
						contactName: true,
						email: true,
						city: true,
						country: true,
					},
				},
				lines: {
					columns: {
						id: true,
						description: true,
						detail: true,
						quantity: true,
						unitPrice: true,
						amount: true,
					},
					orderBy: (l, { asc }) => asc(l.id),
				},
			},
		}),
		m.invoices_not_found(),
	);
	return {
		...row,
		kind: "invoice" as const,
		organization: currentTenant().name,
		state: invoiceState(row, currentDay()),
		totals: invoiceTotals(row.lines, row.vatRate),
		lines: row.lines.map((line) => ({ ...line, order: null, orderId: null })),
	};
}
