/**
 * When the app's bars are small (`app-bars.svelte`): once one scrolls down to read on, until one
 * scrolls up again, or is back at the top.
 */
export interface Bars {
	small: boolean;
	/** Where the page last turned: its highest point on the way down, its lowest on the way up. */
	turn: number;
}

/** How far one scrolls down before they shrink, and up before they're back, in px. */
const down = 24;
const up = 12;
/** Near its top a page has its bars, and one that scrolls less than `least` keeps them. */
const top = 48;
const least = 160;

/** The bars once the page is at `y` of the `max` it can scroll. */
export function scrolledTo({ small, turn }: Bars, y: number, max: number): Bars {
	// Past its ends a page bounces, which is no scrolling back.
	const at = Math.min(Math.max(y, 0), Math.max(max, 0));
	if (at < top || max < least) return { small: false, turn: at };
	if (small) {
		const lowest = Math.max(turn, at);
		return lowest - at >= up ? { small: false, turn: at } : { small, turn: lowest };
	}
	const highest = Math.min(turn, at);
	return at - highest >= down ? { small: true, turn: at } : { small, turn: highest };
}
