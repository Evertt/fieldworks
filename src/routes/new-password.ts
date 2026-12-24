/** What a new password must be, wherever one is chosen: an invitation, a reset, the account page. */
import * as v from "valibot";

import { formatNumber } from "#lib/i18n/index.ts";

const MIN_PASSWORD = 8;
const MAX_PASSWORD = 128;

/** A new password. Its field's name starts with an underscore, which keeps it out of the page. */
export const newPassword = () =>
	v.pipe(
		v.string(),
		v.minLength(MIN_PASSWORD, (issue) =>
			m.auth_invite_password_min({ min: formatNumber(issue.requirement) }),
		),
		v.maxLength(MAX_PASSWORD, (issue) =>
			m.auth_invite_password_max({ max: formatNumber(issue.requirement) }),
		),
	);
