import { letterhead } from "#lib/company/server/index.ts";
import { isDoneOrder } from "#lib/models.ts";
import { type Viewer, viewer } from "#lib/server/access/viewer.ts";
import { currentTenant, requireTenant } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { collect } from "#lib/server/extensions.ts";
import { orNotFound } from "#lib/server/records.ts";

import { visitBlockers, workOrderParts } from "../extensions.ts";
import { labourBasis } from "../time/time.ts";
import { approvedCopy } from "./approval.ts";
import { readPrintedOrder } from "./work-record.ts";

type Printable = NonNullable<Awaited<ReturnType<typeof readPrintedOrder>>>;

/** Both the review and the delivered document ask the same enabled modules about
 * the same ordered units. Failure of a contributor must fail the whole read. */
async function printableParts({ job, record }: Printable, runner: Transaction) {
	const unitIds = record.units.map((unit) => unit.id);
	return (await collect(workOrderParts, { orderId: job.id, unitIds, runner })).flat();
}

/**
 * The engineer's read-only preview. Explicitly project what a customer may see.
 * Neither a previous sign-off nor the form's permissions, versions, staff ids or
 * internal notes belong here. The result is a preview, never authority to complete.
 */
export async function previewWorkOrder(printed: Printable, tx: Transaction) {
	const { job, record, photos } = printed;
	const [parts, checks] = await Promise.all([
		printableParts(printed, tx),
		collect(visitBlockers, { orderId: job.id, tx }),
	]);
	const { minutes, typed } = labourBasis(job.laborHours, record.time);
	const blockers = checks.flat();
	if (!parts.some((part) => part.recordsWork)) {
		blockers.push({ section: "result", message: m.portal_review_missing_result() });
	}
	return {
		blockers,
		labour: { minutes, typed },
		// Follow-up isn't a promise on the signed work order.
		next: { scheduledFor: job.scheduledFor, scheduledUntil: job.scheduledUntil, followUp: null },
		public: {
			organization: currentTenant().name,
			number: job.number,
			type: job.type,
			customer: job.customer.name,
			contact: job.customer.contactName,
			reference: job.customerReference,
			description: job.description,
			remarks: job.customerRemarks,
			engineer: record.engineer,
			colleagues: record.colleagues.map(({ name }) => name),
			sites: record.sites,
			units: record.units.map(
				({ id, name, serialNumber, manufacturer, model, location, site }) => ({
					id,
					name,
					serialNumber,
					manufacturer,
					model,
					location,
					siteId: site.id,
				}),
			),
			parts,
			photos,
			minutes,
			time: record.time.map((entry) => ({
				day: entry.day,
				worker: entry.worker,
				workStart: entry.workStart,
				workEnd: entry.workEnd,
				breakMinutes: entry.breakMinutes,
				workMinutes: entry.workMinutes,
				travelToMinutes: entry.travelToMinutes,
				travelBackMinutes: entry.travelBackMinutes,
				distanceTo: entry.distanceTo,
				distanceBack: entry.distanceBack,
				extraMinutes: entry.extraMinutes,
				extraDescription: entry.extraDescription,
				extraUnforeseen: entry.extraUnforeseen,
				correctionMinutes: entry.correctionMinutes,
			})),
		},
	};
}

/**
 * What the work order of the done order `id` says now, as `reader` may have it, or nothing: read in
 * a transaction, so that all of it is of the order `reader` may have, not of what it was changed to
 * between two reads; and the mail with it takes it in the one that decides who gets it.
 */
export async function readWorkOrder(id: number, reader: Viewer, tx: Transaction) {
	const printed = await readPrintedOrder({ id }, reader, tx);
	if (!printed || !isDoneOrder(printed.job.status)) return undefined;
	const copy = await approvedCopy(tx, printed.job, reader, printed.record.units);
	if (copy === "restricted") return undefined;
	const [parts, company] = await Promise.all([
		copy ? [] : printableParts(printed, tx),
		letterhead(tx),
	]);
	return { ...printed, parts, company, organization: currentTenant().name, copy };
}

/**
 * The work order of order `id` as a PDF, for whoever may have it, in every shell; a 404 for anyone
 * else. What makes PDFs is only loaded when one is asked for.
 */
export async function serveWorkOrder(id: string) {
	requireTenant();
	const [{ workOrderPdf }, { pdfResponse }] = await Promise.all([
		import("./work-order-pdf.ts"),
		import("#lib/server/pdf.ts"),
	]);
	const reader = await viewer();
	const found = orNotFound(
		/^[1-9]\d{0,14}$/.test(id)
			? await db.transaction((tx) => readWorkOrder(Number(id), reader, tx))
			: undefined,
		m.common_error_not_found(),
	);
	return pdfResponse(await workOrderPdf(found), found.job.number);
}
