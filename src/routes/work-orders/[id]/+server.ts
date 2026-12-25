import type { RequestHandler } from "@sveltejs/kit";

import { serveWorkOrder } from "#lib/orders/server/index.ts";

/**
 * An order's work order as a PDF, for whoever may have it, in every shell: `serveWorkOrder()` checks
 * it (the guard in `hooks.server.ts` leaves it to it).
 */
export const GET: RequestHandler = ({ params }) => serveWorkOrder(params.id!);
