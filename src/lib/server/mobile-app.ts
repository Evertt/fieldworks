/** The server's side of the mobile app (`#lib/mobile-app.ts`): nothing for a browser's requests. */
import type { Handle } from "@sveltejs/kit/hooks";

import {
	APP_API_HEADER,
	APP_OUTDATED_CODE,
	APP_OUTDATED_STATUS,
	APP_SCOPE_HEADER,
	OLDEST_APP_API,
} from "#lib/mobile-app.ts";

/** Whose data the request reads, as a digest: the user, in this organization, with these roles. */
async function scopeOf({ user, tenant }: App.Locals) {
	if (!user) return "";
	const whose = JSON.stringify([user.id, tenant?.organizationId, tenant?.roles.toSorted()]);
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(whose));
	return Buffer.from(digest).toString("hex");
}

/** Refuses an app older than the server still answers, and tells the others whose each answer is. */
export const handleMobileApp: Handle = async ({ event, resolve }) => {
	const api = event.request.headers.get(APP_API_HEADER);
	if (api === null) return resolve(event);
	if (!(Number(api) >= OLDEST_APP_API)) {
		return Response.json({ code: APP_OUTDATED_CODE }, { status: APP_OUTDATED_STATUS });
	}
	const response = await resolve(event);
	// A copy: a redirect's headers can't be changed.
	const answer = new Response(response.body, response);
	answer.headers.set(APP_SCOPE_HEADER, await scopeOf(event.locals));
	return answer;
};
