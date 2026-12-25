import type { RequestHandler } from "@sveltejs/kit";

/**
 * An order's work order as a PDF, for whoever may have it, in every shell (the guard in
 * `hooks.server.ts` leaves it to `serveWorkOrder()`). It loads what makes PDFs only when asked.
 */
export const GET: RequestHandler = async ({ params }) => {
	const { serveWorkOrder } = await import("#lib/orders/server/work-order-pdf.ts");
	return serveWorkOrder(params.id!);
};
