/** The app starts in the engineer portal; signed out, its first call leads to the login page. */
import { redirect } from "@sveltejs/kit";

import { shells } from "#lib/auth/index.ts";

export const load = () => redirect(307, shells.engineer.home);
