/**
 * The app starts in the portal of who is signed in (`getAppHome()`); signed out, that call leads to
 * the login page. Who has neither portal stays here, on the page that says so.
 */
import { redirect } from "@sveltejs/kit";

import { getAppHome } from "#lib/auth/session.remote.ts";

export async function load() {
	const home = await getAppHome();
	if (home) redirect(307, home);
}
