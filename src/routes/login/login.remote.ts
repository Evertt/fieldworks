import { getRequestEvent } from "$app/server";
import { redirect } from "@sveltejs/kit";
import { isAPIError } from "better-auth/api";
import * as v from "valibot";

import { isOtherPortal, shellOf } from "#lib/auth/index.ts";
import { email } from "#lib/schema.ts";
import { auth, loadTenant } from "#lib/server/auth/index.ts";
import { Refused } from "#lib/server/refused.ts";
import { forAnyone } from "#lib/server/remote-functions.ts";

import { safeRedirect } from "./redirect.ts";

export const login = forAnyone.form(
	v.object({
		email: email(m.auth_email_required),
		// The leading underscore keeps the password out of the page after a failed submission.
		_password: v.pipe(v.string(), v.nonEmpty(m.auth_password_required)),
		redirectTo: v.optional(v.string()),
	}),
	async ({ email, _password, redirectTo }) => {
		let userId: string;
		try {
			// Sets the session cookie through the `sveltekitCookies` plugin.
			({
				user: { id: userId },
			} = await auth.api.signInEmail({
				body: { email, password: _password },
				headers: getRequestEvent().request.headers,
			}));
		} catch (e) {
			if (isAPIError(e) && e.statusCode === 401) throw new Refused(m.auth_incorrect());
			if (isAPIError(e) && e.statusCode < 500) throw new Refused(e.message || m.auth_failed());
			throw e;
		}
		// Back to the page they came for. Where it's another shell's than theirs, that sends them
		// home: the office shell an engineer or contact (`getCurrentTenant`), as the page loads
		// client-side; a page loaded in full the guard (`handleGuard` in `hooks.server.ts`).
		// A portal's page asked for by who works in the other (the mobile app, where one phone may be
		// used by both, has no guard) leads to their own.
		const target = safeRedirect(redirectTo);
		const shell = shellOf((await loadTenant(userId, null))?.roles ?? []);
		// No page asked for: straight to their shell's home, not through the office's.
		redirect(303, target === "/" || isOtherPortal(target, shell) ? shell.home : target);
	},
);
