/**
 * A tapped notification (`src/routes/notifications/[id]/+server.ts`): asks the server where it leads,
 * as only that knows what it's about now and who may read it.
 */
import { redirect } from "@sveltejs/kit";

import { fetchBackend } from "../../../transport.ts";

export async function load({ params }: { params: { id: string } }) {
	const response = await fetchBackend(`/notifications/${encodeURIComponent(params.id)}`);
	redirect(307, response.headers.get("location") ?? "/");
}
