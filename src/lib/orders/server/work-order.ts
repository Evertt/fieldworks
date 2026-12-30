import { letterhead } from "#lib/company/server/index.ts";
import { isDoneOrder } from "#lib/models.ts";
import { type Viewer, viewer } from "#lib/server/access/viewer.ts";
import { currentTenant, requireTenant } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { collect } from "#lib/server/extensions.ts";
import { orNotFound } from "#lib/server/records.ts";

import { workOrderParts } from "../extensions.ts";
import { readPrintedOrder } from "./work-record.ts";

/**
 * What the work order of the done order `id` says now, as `reader` may have it, or nothing: read in
 * a transaction, so that all of it is of the order `reader` may have, not of what it was changed to
 * between two reads; and the mail with it takes it in the one that decides who gets it.
 */
export async function readWorkOrder(id: number, reader: Viewer, tx: Transaction) {
	const printed = await readPrintedOrder({ id }, reader, tx);
	if (!printed || !isDoneOrder(printed.job.status)) return undefined;
	const unitIds = printed.record.units.map((unit) => unit.id);
	const [parts, company] = await Promise.all([
		collect(workOrderParts, { orderId: id, unitIds, whole: printed.job.whole, runner: tx }),
		letterhead(tx),
	]);
	return { ...printed, parts: parts.flat(), company, organization: currentTenant().name };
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
