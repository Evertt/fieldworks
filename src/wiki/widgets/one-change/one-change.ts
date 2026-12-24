/** What happens when someone changes something, for `<OneChange>`: from the page to the others that show it. */
import { m } from "#lib/paraglide/messages.js";
import type { Lane, Step } from "#wiki/parts/sequence.ts";

export const lanes: readonly Lane[] = [
	{ name: m.wiki_change_page },
	{ name: m.wiki_term_gate, term: "gate", accent: true },
	{ name: m.wiki_term_handler, term: "handler" },
	{ name: m.wiki_term_db, term: "db" },
	{ name: m.wiki_change_others, term: "live" },
];

export const steps: readonly Step[] = [
	{ from: 0, to: 1, text: m.wiki_change_send },
	{ from: 1, to: 1, text: m.wiki_change_gate },
	{ from: 1, to: 2, text: m.wiki_change_run },
	{ from: 2, to: 2, text: m.wiki_change_check },
	{ from: 2, to: 3, text: m.wiki_change_begin },
	{ from: 3, to: 3, text: m.wiki_change_write },
	{ from: 3, to: 2, text: m.wiki_change_commit, dashed: true },
	{ from: 2, to: 4, text: m.wiki_change_announce, dashed: true },
	{ from: 2, to: 0, text: m.wiki_change_answer, dashed: true },
	{ from: 4, to: 4, text: m.wiki_change_refresh },
	{ from: 2, to: 2, text: m.wiki_change_after },
];
