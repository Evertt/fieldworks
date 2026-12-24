import type { Component, Snippet } from "svelte";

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
	/** The card. It's told when the "Add" row opened it, to open its dialog at once if it has one. */
	card: Snippet<[boolean]>;
}

/** Brings a card just added into view, with the focus on its first field if it has one. */
export function startIn(card: Element | null) {
	card?.firstElementChild?.scrollIntoView({ block: "nearest" });
	card
		?.querySelector<HTMLElement>("input:not([type=hidden], [type=file]), textarea")
		?.focus({ preventScroll: true });
}
