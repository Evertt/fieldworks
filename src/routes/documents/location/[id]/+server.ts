import type { RequestHandler } from "@sveltejs/kit";

import { serveLocationDocument } from "#lib/equipment/server/index.ts";

/** Resolve every download against current order access and the office sharing flag. */
export const GET: RequestHandler = ({ params }) => serveLocationDocument(params.id!);
