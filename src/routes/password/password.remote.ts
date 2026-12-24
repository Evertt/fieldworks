import { getRequestEvent } from "$app/server";
import { invalid } from "@sveltejs/kit";
import { isAPIError } from "better-auth/api";
import * as v from "valibot";

import { email } from "#lib/schema.ts";
import { auth } from "#lib/server/auth/index.ts";
import { Refused } from "#lib/server/refused.ts";
import { forAnyone } from "#lib/server/remote-functions.ts";

import { newPassword } from "../new-password.ts";

/**
 * Mails a link to choose a new password to `email`, if it has an account. The answer is the same if
 * it hasn't: who has one here is nobody else's business.
 */
export const askForPassword = forAnyone.form(
	v.object({ email: email(m.auth_email_required) }),
	async ({ email }) => {
		await auth.api.requestPasswordReset({
			body: { email },
			headers: getRequestEvent().request.headers,
		});
		return { email };
	},
);

/** Sets the password of whoever the mailed `token` was made for, and signs them out everywhere. */
export const choosePassword = forAnyone.form(
	v.object({ token: v.string(), _password: newPassword(), _confirm: v.string() }),
	async ({ token, _password, _confirm }, issue) => {
		if (_password !== _confirm) invalid(issue._confirm(m.auth_invite_passwords_differ()));
		try {
			await auth.api.resetPassword({ body: { token, newPassword: _password } });
		} catch (e) {
			// Used, expired or made up.
			if (isAPIError(e) && e.statusCode < 500) throw new Refused(m.auth_reset_invalid());
			throw e;
		}
		return { done: true };
	},
);
