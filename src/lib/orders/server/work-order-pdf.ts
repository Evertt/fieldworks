/**
 * An order's work order (werkbon) as a PDF, for every order: the job, its customer and sites, its
 * units, the time worked, what the modules add (`orders.workOrderParts`: the materials used, the
 * units' checklists) and the signatures. What the mail with the signed work order has attached
 * (`signed-mail.ts`), for customers without an account, and what every shell opens at
 * `/work-orders/<id>`. Made when it's asked for, from the order as it is then, in the request's
 * language; never in a transaction, which holds every other request.
 */
import { siteAddressLine } from "#lib/customers/index.ts";
import { unitLine, unitTitle } from "#lib/equipment/index.ts";
import {
	formatDate,
	formatDateTime,
	formatHours,
	formatMinutes,
	formatNumber,
	label,
} from "#lib/i18n/index.ts";
import { pdfSheet } from "#lib/server/pdf.ts";

import { plannedUntil } from "../display.ts";
import { labourBasis, payableMinutes, timeLines } from "../time/time.ts";
import type { readWorkOrder } from "./work-order.ts";

/** A work order as a PDF. */
export async function workOrderPdf({
	job,
	record,
	photos,
	parts,
	company,
	organization,
	copy,
}: NonNullable<Awaited<ReturnType<typeof readWorkOrder>>>) {
	const title = copy
		? copy.document.title + " · " + copy.document.number
		: m.orders_pdf_title({ number: job.number });
	if (copy) organization = copy.document.organization;
	const sheet = await pdfSheet({
		title,
		author: organization,
		continued: `${organization} · ${title}`,
	});
	const { left, right, width, text, wrap } = sheet;

	const heading = (value: string, needed = 40) => {
		sheet.y -= 12;
		const style = { size: 12, bold: true };
		sheet.ensure((wrap(value, width, style).length - 1) * 15 + needed);
		sheet.paragraph(value, style);
		sheet.y += 8;
		sheet.rule();
		sheet.y -= 15;
	};
	/** Texts on the left, with `value` on the right of them. */
	const row = (value: string, end?: string | null, below?: string | null) => {
		const room = end ? width - 150 : width;
		const ends = end ? wrap(end, 130) : [];
		sheet.ensure(Math.max(wrap(value, room).length, ends.length) * 13);
		const top = sheet.y;
		for (const part of ends) {
			text(part, right, { align: "right" });
			sheet.y -= 13;
		}
		const bottom = sheet.y;
		sheet.y = top;
		sheet.paragraph(value, { width: room });
		// Beside a long value on the right, before what's below goes on to a next page.
		if (!below) sheet.y = Math.min(sheet.y, bottom);
		else if (sheet.y > bottom) sheet.y = bottom;
		if (below) sheet.paragraph(below, { size: 9, muted: true, width: room });
		sheet.y -= 3;
	};

	// Reviewed documents never borrow facts, labels, or the company header from today's order.
	if (copy) {
		const { document: approved } = copy;
		sheet.paragraph(approved.organization, { size: 16, bold: true });
		sheet.paragraph(title, { size: 14, bold: true });
		for (const section of approved.amendment
			? [approved.amendment, ...approved.sections]
			: approved.sections) {
			heading(section.heading, 60);
			if (section.detail) sheet.paragraph(section.detail);
			for (const line of section.lines) row(line.text, line.value, line.remark);
			if (section.closing) sheet.paragraph(section.closing);
		}
		if (copy.signature) sheet.paragraph(approved.scope);
		heading(approved.signatures, 180);
		sheet.paragraph(copy.accepted);
		const mark =
			(who: string, name: string | null, image: string | null) =>
			async (x: number, column: number) => {
				sheet.paragraph(who, { x, width: column, bold: true });
				if (image) {
					if (!(await sheet.signature(image, x, sheet.y, column, 70)))
						throw new Error("Unreadable approved signature");
					sheet.y -= 76;
				}
				sheet.paragraph(name ?? copy.unsignedReason ?? "", { x, width: column });
			};
		const clientMark = mark(approved.client, copy.signerName, copy.signature);
		if (copy.engineerSignature)
			await sheet.columns(
				clientMark,
				mark(approved.engineer, copy.engineerName, copy.engineerSignature),
			);
		else await clientMark(left, width);
		return sheet.save();
	}

	// --- Header ---------------------------------------------------------------------------------
	text(organization, left, { size: 18, bold: true });
	text(m.orders_pdf_heading(), right, { size: 18, bold: true, align: "right" });
	sheet.y -= 20;
	text(job.number, right, { size: 11, align: "right" });
	await sheet.letterhead(company);

	// --- Customer and job -----------------------------------------------------------------------
	sheet.y -= 34;
	const workers = [record.engineer, ...record.colleagues.map((one) => one.name)];
	const facts: [string, string | null | undefined][] = [
		[m.orders_column_type(), label("orderType", job.type)],
		[
			m.orders_column_scheduled(),
			job.scheduledFor &&
				formatDateTime(job.scheduledFor) + plannedUntil(job.scheduledFor, job.scheduledUntil),
		],
		[m.orders_pdf_completed(), job.completedAt && formatDateTime(job.completedAt)],
		[m.orders_pdf_engineers(), workers.filter(Boolean).join(", ")],
		[m.orders_customer_reference(), job.customerReference],
	];
	await sheet.columns(
		(x, column) => {
			text(m.orders_customer(), x, { size: 9, muted: true });
			sheet.y -= 15;
			sheet.paragraph(job.customer.name, { x, bold: true, width: column });
			if (job.customer.contactName) sheet.paragraph(job.customer.contactName, { x, width: column });
			for (const site of record.sites) {
				sheet.y -= 4;
				sheet.paragraph(site.name, { x, width: column });
				sheet.paragraph(siteAddressLine(site), { x, width: column, size: 9, muted: true });
			}
		},
		(x) => {
			for (const [name, value] of facts) {
				if (!value) continue;
				text(name, x, { size: 9, muted: true });
				sheet.paragraph(value, { x: x + 85 });
				sheet.y -= 2;
			}
		},
	);

	heading(m.orders_field_description());
	sheet.paragraph(job.description);
	if (job.customerRemarks) {
		sheet.y -= 6;
		sheet.paragraph(m.orders_customer_remarks(), { size: 9, muted: true });
		sheet.paragraph(job.customerRemarks);
	}

	// --- What was done --------------------------------------------------------------------------
	if (record.units.length) {
		heading(m.common_count_units({ count: record.units.length }));
		for (const unit of record.units) row(unitTitle(unit), unit.location ?? "", unitLine(unit));
	}
	for (const part of parts) {
		heading(part.heading, 60);
		if (part.detail) {
			sheet.paragraph(part.detail, { size: 9, muted: true });
			sheet.y -= 3;
		}
		for (const line of part.lines) row(line.text, line.value, line.remark);
		if (part.closing) sheet.paragraph(part.closing);
	}
	if (record.time.length) {
		heading(m.orders_time_title(), 60);
		for (const entry of record.time) {
			row(
				`${formatDate(entry.day)} · ${entry.worker}`,
				formatMinutes(payableMinutes(entry)),
				timeLines(entry).join("\n"),
			);
		}
		const labour = labourBasis(job.laborHours, record.time);
		sheet.ensure(14);
		text(labour.typed ? m.orders_time_entered() : m.orders_time_total(), left, { bold: true });
		text(formatMinutes(labour.minutes), right, { bold: true, align: "right" });
		sheet.y -= 16;
	} else if (job.laborHours) {
		// Entered as one number, not per visit.
		heading(m.orders_time_title());
		row(m.orders_time_entered(), formatHours(job.laborHours));
	}

	if (photos.length) {
		heading(m.orders_photos());
		for (const [index, photo] of photos.entries()) {
			row(
				m.orders_photo_alt({ number: formatNumber(index + 1) }),
				formatDateTime(photo.addedAt),
				photo.addedBy,
			);
		}
	}

	// --- Signatures -----------------------------------------------------------------------------
	const signoff = record.signoff ?? record.unsigned;
	if (signoff) {
		heading(m.orders_pdf_signatures(), 150);
		const signed =
			(who: string, name: string | null, image: string | null, reason?: string | null) =>
			async (x: number, column: number) => {
				text(who, x, { size: 9, muted: true });
				sheet.y -= 16;
				if (!image) {
					const why = reason ? m.orders_pdf_unsigned_because({ reason }) : m.orders_pdf_unsigned();
					sheet.paragraph(why, { x, width: column });
					return;
				}
				if (await sheet.signature(image, x, sheet.y + 10, column, 70)) sheet.y -= 76;
				else sheet.paragraph(m.orders_pdf_signature_unreadable(), { x, width: column });
				sheet.paragraph(name ?? "", { x, width: column });
				const at = formatDateTime(signoff.signedAt);
				sheet.paragraph(at, { x, width: column, size: 9, muted: true });
			};
		await sheet.columns(
			signed(m.orders_customer(), signoff.signerName, signoff.signature, signoff.unsignedReason),
			signed(m.orders_engineer(), signoff.engineerName, signoff.engineerSignature),
		);
	}

	return sheet.save();
}
