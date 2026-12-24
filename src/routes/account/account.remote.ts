/** Somebody's own account, whatever their role: it's theirs, not an organization's. */
import { getRequestEvent } from "$app/server";
import { invalid } from "@sveltejs/kit";
import { isAPIError } from "better-auth/api";
import * as v from "valibot";

import { text, textMax } from "#lib/schema.ts";
import { auth, currentUser, forgetResetLinks } from "#lib/server/auth/index.ts";
import { forUsers } from "#lib/server/remote-functions.ts";

import { newPassword } from "../new-password.ts";

export const getAccount = forUsers.query(async () => {
	const { name, email } = currentUser();
	return { name, email };
});

export const renameAccount = forUsers.form(
	v.object({ name: v.pipe(text(m.auth_invite_name_required), textMax(100)) }),
	async ({ name }) => {
		const { headers } = getRequestEvent().request;
		await auth.api.updateUser({ body: { name }, headers });
		// What this request already knows of them is the old name.
		getAccount().set({ name, email: currentUser().email });
	},
);

/** Changes their password, and signs out everywhere but here. */
export const changePassword = forUsers.form(
	v.object({
		_current: v.pipe(v.string(), v.nonEmpty(m.auth_password_required)),
		_password: newPassword(),
		_confirm: v.string(),
	}),
	async ({ _current, _password, _confirm }, issue) => {
		if (_password !== _confirm) invalid(issue._confirm(m.auth_invite_passwords_differ()));
		try {
			await auth.api.changePassword({
				body: { currentPassword: _current, newPassword: _password, revokeOtherSessions: true },
				headers: getRequestEvent().request.headers,
			});
			await forgetResetLinks(currentUser().id);
		} catch (e) {
			if (isAPIError(e) && e.statusCode < 500) invalid(issue._current(m.auth_password_wrong()));
			throw e;
		}
	},
);
