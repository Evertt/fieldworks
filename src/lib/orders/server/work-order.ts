import { viewer } from "#lib/server/access/viewer.ts";
import { requireTenant } from "#lib/server/auth/index.ts";
import { orNotFound } from "#lib/server/records.ts";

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
	const { bytes, number } = orNotFound(
		/^[1-9]\d{0,14}$/.test(id) ? await workOrderPdf(Number(id), await viewer()) : undefined,
		m.common_error_not_found(),
	);
	return pdfResponse(bytes, number);
}
