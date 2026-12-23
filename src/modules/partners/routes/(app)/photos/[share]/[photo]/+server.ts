import type { RequestHandler } from "@sveltejs/kit";

import { sharedPhoto } from "#modules/partners/server/card.ts";
export const GET: RequestHandler = ({ params }) =>
	sharedPhoto(Number(params.share), Number(params.photo));
