import type { RequestHandler } from "@sveltejs/kit";

import { locationDocuments } from "#lib/equipment/server/index.ts";

/** A location's document, for whoever may read the location now: never kept by the browser. */
export const GET: RequestHandler = ({ params }) => locationDocuments.serve(params.id!);
