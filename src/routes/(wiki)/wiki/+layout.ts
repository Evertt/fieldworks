import { error } from "@sveltejs/kit";

import { hasWiki } from "#lib/brand.ts";

// Server-rendered on every request, not prerendered: a prerendered page can't show the visitor's
// theme (docs/plans/wiki.md, "Decisions after the spike").
export const prerender = false;
export const ssr = true;
export const csr = true;

/** Another brand has no wiki. */
export const load = () => {
	if (!hasWiki) error(404);
};
