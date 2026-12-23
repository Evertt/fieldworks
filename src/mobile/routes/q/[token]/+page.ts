/**
 * A scanned QR code (`src/routes/q/[token]/+server.ts`): asks the server where it leads, which may
 * also make another of the user's organizations their current one.
 */
import { error, redirect } from "@sveltejs/kit";

import { m } from "#lib/paraglide/messages.js";

import { fetchBackend } from "../../../transport.ts";

export async function load({ params }: { params: { token: string } }) {
	const response = await fetchBackend(`/q/${encodeURIComponent(params.token)}`);
	const target = response.headers.get("location");
	if (!target) error(404, m.equipment_qr_not_found());
	redirect(307, target);
}
