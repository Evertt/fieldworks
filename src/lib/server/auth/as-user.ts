import { getRequestEvent } from "$app/server";
import { isAPIError } from "better-auth/api";

import { Refused } from "#lib/server/refused.ts";

/**
 * Runs one of better-auth's endpoints as the signed-in user, with the request's headers.
 * better-auth checks permissions again. What it refuses is shown in the form, in its own words
 * (which are in English) or, without any, the caller's `fallback`. Other errors are thrown as they are.
 */
export async function asUser<T>(
	call: (headers: Headers) => Promise<T>,
	fallback: () => string,
): Promise<T> {
	try {
		return await call(getRequestEvent().request.headers);
	} catch (e) {
		if (isAPIError(e) && e.statusCode < 500) throw new Refused(e.message || fallback());
		throw e;
	}
}
