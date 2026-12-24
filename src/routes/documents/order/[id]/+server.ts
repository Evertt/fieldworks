import type { RequestHandler } from "@sveltejs/kit";

import { orderDocuments } from "#lib/orders/server/index.ts";

/** Resolve every download against current order access and the office sharing flag. */
export const GET: RequestHandler = ({ params }) => orderDocuments.serve(params.id!);
