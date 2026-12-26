/**
 * The client hooks of a mobile build, in place of `src/hooks.client.ts`, which they run after
 * connecting the bundled pages to the server (SvelteKit awaits `init` before the first page).
 */
import type { ClientInit } from "@sveltejs/kit/hooks";

import {
	DENSITY_COOKIE,
	parseDensity,
	tableDensity,
} from "#lib/components/data-table/density.svelte.ts";

import { init as initApp } from "../hooks.client.ts";
import { keepCookies, scriptCookies } from "./cookies.ts";
import { showFiles } from "./files.ts";
import { sendPlainForms } from "./forms.ts";
import { connectBackend } from "./transport.ts";

export { handleError } from "../hooks.client.ts";

export const init: ClientInit = async () => {
	// The whole app has a phone's tap sizes, the office's pages and what opens over them too.
	document.body.dataset.touch = "";
	keepCookies();
	// On the web the server renders it into the page.
	const density = scriptCookies().find(([name]) => name === DENSITY_COOKIE)?.[1];
	if (density) tableDensity.current = parseDensity(density);
	await connectBackend();
	sendPlainForms();
	showFiles();
	await initApp();
};
