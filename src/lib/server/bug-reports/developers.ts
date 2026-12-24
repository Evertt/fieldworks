/**
 * The developers: signed-in users whose email is in `DEVELOPER_EMAILS`. Only they may open
 * `/ops` (the bug reports, and every organization's deleted records), whatever their own is, if any.
 */
import { error } from "@sveltejs/kit";

import { asAdmitted } from "#lib/server/access/viewer.ts";
import { requireUser, tenantOf } from "#lib/server/auth/index.ts";
import { startRun } from "#lib/server/auth/runs.ts";
import type { Runner } from "#lib/server/db/index.ts";
import { orNotFound } from "#lib/server/records.ts";

import { bugReportSettings } from "./settings.ts";

/** Whether `email` is a developer's. */
const isDeveloper = (email: string) =>
	bugReportSettings.developers.includes(email.trim().toLowerCase());

/**
 * The signed-in developer; everyone else gets a 404 (signed out a 401), so the pages don't say
 * they exist. The gate of `forDevelopers` (`#lib/server/remote-functions.ts`).
 */
export function requireDeveloper() {
	const user = requireUser();
	if (!isDeveloper(user.email)) error(404, m.common_error_not_found());
	return user;
}

/**
 * Runs `work` in organization `organizationId` as the signed-in developer, with a manager's rights:
 * `currentTenant()` is that organization with the developer as its user, `viewer()` its office, and
 * the log names the developer. Checks the developer itself, so no work runs without the gate; an
 * unknown organization is a 404 too.
 */
export async function asDeveloperIn<T>(
	organizationId: string,
	work: () => T | Promise<T>,
	runner?: Runner,
) {
	const user = requireDeveloper();
	const tenant = orNotFound(
		await tenantOf(organizationId, { roles: ["admin"] }, runner),
		m.common_error_not_found(),
	);
	return await startRun({ user, tenant }, () => asAdmitted("office", async () => await work()));
}
