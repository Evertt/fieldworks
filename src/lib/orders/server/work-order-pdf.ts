/**
 * An order's work order (werkbon) as a PDF, for every order: the job, its customer and sites, its
 * units, the time worked, what the modules add (`orders.workOrderParts`: the materials used, the
 * units' checklists) and the signatures. What the mail with the signed work order has attached
 * (`signed-mail.ts`), for customers without an account, and what every shell opens at
 * `/work-orders/<id>`. Made when it's asked for, from the order as it is then, in the request's
 * language; never in a transaction, which holds every other request.
 */
import { error } from "@sveltejs/kit";

import { letterhead } from "#lib/company/server/index.ts";
import { siteAddressLine } from "#lib/customers/index.ts";
import { unitLine, unitTitle } from "#lib/equipment/index.ts";
import {
	formatDate,
	formatDateTime,
	formatKilometres,
	formatMinutes,
	label,
} from "#lib/i18n/index.ts";
import { viewer, type Viewer } from "#lib/server/access/viewer.ts";
import { currentTenant, requireTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { customer, order } from "#lib/server/db/schema.ts";
import { collect } from "#lib/server/extensions.ts";
import { pdfResponse, pdfSheet } from "#lib/server/pdf.ts";

import { plannedUntil } from "../display.ts";
import { workOrderParts } from "../extensions.ts";
import { payableMinutes, timeTotals } from "../time/time.ts";
import { printedWorkOrder, readWorkRecord } from "./work-record.ts";

/** The work order of order `id` as `reader` may have it (`printedWorkOrder()`), or nothing. */
async function loadPrinted(id: number, reader: Viewer) {
	const scope = await printedWorkOrder({ id }, reader);
	const [[job], record] = await Promise.all([
		db
			.select({
				id: order.id,
				number: order.number,
				type: order.type,
				description: order.description,
				scheduledFor: order.scheduledFor,
				scheduledUntil: order.scheduledUntil,
				completedAt: order.completedAt,
				customerReference: order.customerReference,
				customerRemarks: order.customerRemarks,
				customer: { name: customer.name, contactName: customer.contactName },
			})
			.from(order)
			.innerJoin(...tenantJoin(customer, order.customerId))
			.where(scope.where),
		readWorkRecord(scope),
	]);
	if (!job || !record) return undefined;
	const unitIds = record.units.map((unit) => unit.id);
	const parts = (await collect(workOrderParts, { orderId: job.id, unitIds })).flat();
	return { job, record, parts };
}

/** The work order of order `id` as a PDF, as `reader` may have it, or nothing. */
export async function workOrderPdf(id: number, reader: Viewer) {
	const [printed, company] = await Promise.all([loadPrinted(id, reader), letterhead()]);
	if (!printed) return undefined;
	const { job, record, parts } = printed;
	const organization = currentTenant().name;
	const title = m.orders_pdf_title({ number: job.number });
	const sheet = await pdfSheet({
		title,
		author: organization,
		continued: `${organization} · ${title}`,
	});
	const { left, right, width, text, wrap } = sheet;
	const half = width / 2;

	const heading = (value: string, needed = 40) => {
		sheet.y -= 12;
		sheet.ensure(needed);
		text(value, left, { size: 12, bold: true });
		sheet.y -= 7;
		sheet.rule();
		sheet.y -= 15;
	};
	/** Texts on the left, with `value` on the right of the first line. */
	const row = (value: string, end?: string, below?: string | null) => {
		const room = end ? width - 130 : width;
		sheet.ensure(wrap(value, room).length * 13);
		if (end) text(end, right, { align: "right" });
		sheet.paragraph(value, { width: room });
		if (below) sheet.paragraph(below, { size: 9, muted: true, width: room });
		sheet.y -= 3;
	};

	// --- Header ---------------------------------------------------------------------------------
	text(organization, left, { size: 18, bold: true });
	text(m.orders_pdf_heading(), right, { size: 18, bold: true, align: "right" });
	sheet.y -= 20;
	text(job.number, right, { size: 11, align: "right" });
	await sheet.letterhead(company);

	// --- Customer and job -----------------------------------------------------------------------
	sheet.y -= 34;
	const top = sheet.y;
	text(m.orders_customer(), left, { size: 9, muted: true });
	sheet.y -= 15;
	sheet.paragraph(job.customer.name, { bold: true, width: half - 20 });
	if (job.customer.contactName) sheet.paragraph(job.customer.contactName, { width: half - 20 });
	for (const site of record.sites) {
		sheet.y -= 4;
		sheet.paragraph(site.name, { width: half - 20 });
		sheet.paragraph(siteAddressLine(site), { width: half - 20, size: 9, muted: true });
	}
	const bottom = sheet.y;
	sheet.y = top;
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
	for (const [name, value] of facts) {
		if (!value) continue;
		text(name, left + half, { size: 9, muted: true });
		sheet.paragraph(value, { x: left + half + 85 });
		sheet.y -= 2;
	}
	sheet.y = Math.min(sheet.y, bottom);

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
		const travel = (minutes: number, distance: number) =>
			[minutes && formatMinutes(minutes), distance && formatKilometres(distance)]
				.filter(Boolean)
				.join(" · ");
		for (const entry of record.time) {
			const times =
				entry.workStart && entry.workEnd
					? ` · ${m.orders_time_times({ start: entry.workStart, end: entry.workEnd })}`
					: "";
			const way = travel(
				entry.travelToMinutes + entry.travelBackMinutes,
				entry.distanceTo + entry.distanceBack,
			);
			row(
				`${formatDate(entry.day)} · ${entry.worker}${times}`,
				formatMinutes(payableMinutes(entry)),
				[way && `${m.orders_time_travel()}: ${way}`, entry.extraDescription]
					.filter(Boolean)
					.join(" · "),
			);
		}
		const totals = timeTotals(record.time);
		sheet.ensure(14);
		text(m.orders_time_total(), left, { bold: true });
		text(formatMinutes(totals.payable), right, { bold: true, align: "right" });
		sheet.y -= 16;
	}

	// --- Signatures -----------------------------------------------------------------------------
	const { signoff } = record;
	if (signoff) {
		heading(m.orders_pdf_signatures(), 150);
		const start = sheet.y;
		let end = start;
		const signatures = [
			[m.orders_customer(), signoff.signerName, signoff.signature],
			[m.orders_engineer(), signoff.engineerName, signoff.engineerSignature],
		] as const;
		for (const [index, [who, name, image]] of signatures.entries()) {
			const x = left + index * half;
			sheet.y = start;
			text(who, x, { size: 9, muted: true });
			if (image) {
				sheet.image(await sheet.embedPng(image), x, sheet.y - 6, half - 30, 70);
				sheet.y -= 92;
				sheet.paragraph(name ?? "", { x, width: half - 30 });
				sheet.paragraph(formatDateTime(signoff.signedAt), {
					x,
					width: half - 30,
					size: 9,
					muted: true,
				});
			} else {
				sheet.y -= 16;
				const reason = index === 0 && signoff.unsignedReason;
				sheet.paragraph(
					reason ? m.orders_pdf_unsigned_because({ reason }) : m.orders_pdf_unsigned(),
					{ x, width: half - 30 },
				);
			}
			end = Math.min(end, sheet.y);
		}
		sheet.y = end;
	}

	return { number: job.number, bytes: await sheet.save() };
}

/** The work order of order `id` for whoever may have it, in every shell; a 404 for anyone else. */
export async function serveWorkOrder(id: string) {
	requireTenant();
	const printed = /^[1-9]\d{0,14}$/.test(id)
		? await workOrderPdf(Number(id), await viewer())
		: undefined;
	if (!printed) error(404, m.common_error_not_found());
	return pdfResponse(printed.bytes, printed.number);
}
