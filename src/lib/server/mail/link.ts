import { ORIGIN } from "$app/env/private";
import { getRequestEvent } from "$app/server";

/**
 * The web address of `path` in the app, for a mail: on the configured `ORIGIN`, or without one on the
 * address of the request. Only for links that give no access by themselves, whose page asks to sign
 * in. A link that does (an invitation, a new password) is an `accountLink()`
 * (`#lib/server/auth/better-auth.ts`), which never lets a request choose its address in production.
 */
export const mailLink = (path: string) =>
	new URL(path, ORIGIN || getRequestEvent().url.origin).href;
