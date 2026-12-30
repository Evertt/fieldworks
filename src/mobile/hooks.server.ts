/**
 * The server hooks of a mobile build, in place of `src/hooks.server.ts`: they run once, while the
 * build renders the app's one page (`index.html`, an empty shell), so there's no session to load or
 * guard. They fill in what `app.html` leaves to the server; the browser sets the user's own once
 * the app starts (`hooks.client.ts`, `ThemeProvider`).
 */
import "temporal-polyfill/global";
import type { Handle } from "@sveltejs/kit/hooks";

import { brand } from "#lib/brand.ts";
import { m } from "#lib/paraglide/messages.js";
import { escapeHtml } from "#lib/server/mail/html.ts";
import { DEFAULT_THEME } from "#lib/themes/index.ts";

const shell: Record<string, string> = {
	"%paraglide.lang%": "nl",
	"%paraglide.dir%": "ltr",
	"%theme%": DEFAULT_THEME,
	"%mode%": "system",
	"%mode-class%": "",
	"%table-density%": "comfortable",
	"%time-zone%": "",
	"%splash.name%": escapeHtml(brand.name),
	"%splash.label%": escapeHtml(m.common_app_loading({ app: brand.name }, { locale: "nl" })),
	// Under the phone's status bar and home indicator, which the portals leave room for.
	"width=device-width, initial-scale=1": "width=device-width, initial-scale=1, viewport-fit=cover",
};

export const handle: Handle = ({ event, resolve }) =>
	resolve(event, {
		transformPageChunk: ({ html }) =>
			Object.entries(shell).reduce((page, [name, value]) => page.replaceAll(name, value), html),
	});
