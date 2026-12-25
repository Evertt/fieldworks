import type { Component, Snippet } from "svelte";

import type { ChangeStream } from "#lib/activity/index.ts";

/** A card of a record's page that may have nothing in it (see `<RecordPage cards>`). */
export interface OptionalCard {
	/** Unique on the page, e.g. `photos`. */
	id: string;
	/** Whether there's nothing in it: then the page leaves it out. */
	empty: boolean;
	/** Its button in the page's "Add" row while it's empty; none if there's nothing to add here. */
	add?: { label: string; icon: Component };
	/** The column it's in: the main one unless it says otherwise. */
	column?: "main" | "side";
	/**
	 * How the page hears of the first thing in it, added elsewhere, while the card isn't there to
	 * follow the record itself: `refresh` asks its query again when the record changes (with a
	 * `stream`, only for changes in it). None for what comes with the record.
	 */
	follow?: { stream?: ChangeStream; refresh: () => unknown };
	card: Snippet;
}

/**
 * Starts filling in a card just added: brings it into view and presses its button that opens a
 * dialog (marked `data-start`), or puts the focus on its first field, or else its first button.
 */
export function startIn(card: Element | null) {
	if (!card) return;
	card.firstElementChild?.scrollIntoView({ block: "nearest" });
	const first = (selector: string) => card.querySelector<HTMLElement>(selector);
	const opener = first("[data-start]");
	const start =
		opener ??
		first("input:not([type=hidden], [type=file]), textarea") ??
		first("button:not(:disabled)");
	// Also an opener: where the focus returns to once its dialog closes.
	start?.focus({ preventScroll: true });
	opener?.click();
}
