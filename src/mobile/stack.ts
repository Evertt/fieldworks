/**
 * The app's stack of pages: how deep each entry of the webview's history is under its tab. A tab's
 * own page is at the bottom, and each page opened from another is one deeper. So the app knows
 * where a swipe back has somewhere to go, which of the entries before this one a back arrow or a
 * tab leads to, and which way a page moves in.
 *
 * Kept by the index SvelteKit gives an entry, which also counts those that aren't pages (an open
 * dialog, a form's step), so those have none here and belong to the page under them.
 */
export interface StackEntry {
	index: number;
	path: string;
	depth: number;
}

/**
 * The page a URL is of. A part of a record that's shown as a page of its own (an order's time,
 * `?part=time`) is one; a list's filters are not.
 */
export function pageOf(url: URL) {
	const part = url.searchParams.get("part");
	return part ? `${url.pathname}?part=${part}` : url.pathname;
}

/** The entry at `index`, or of the page it lies over. */
export const entryAt = (stack: readonly StackEntry[], index: number) =>
	stack.findLast((entry) => entry.index <= index);

/**
 * The stack with the page at `index` opened from the page before, or, if it `replaces` the one that
 * had this entry, instead of it. (An entry one went back from is taken again by the next page.)
 */
export function opened(
	stack: readonly StackEntry[],
	{
		index,
		path,
		isRoot,
		replaces = false,
	}: { index: number; path: string; isRoot: boolean; replaces?: boolean },
): StackEntry[] {
	const before = stack.filter((entry) => entry.index < index);
	const under = before.at(-1);
	const taken = replaces ? stack.find((entry) => entry.index === index) : undefined;
	// A dialog's entry, over the page it was opened on: what one chose in it (a search's result) was
	// opened from that page.
	const isOver = taken && taken.path === under?.path && taken.depth === under.depth;
	const replaced = isOver ? undefined : taken;
	const depth = isRoot
		? 0
		: replaced
			? replaced.depth
			: // The same page with another filter isn't a page deeper.
				under
				? under.depth + (under.path === path ? 0 : 1)
				: 0;
	return [...before, { index, path, depth }];
}

/** How many entries back the page is that the one at `index` was opened from, if it was from one. */
export function stepsBack(stack: readonly StackEntry[], index: number) {
	const here = entryAt(stack, index);
	if (!here?.depth) return undefined;
	const under = stack.findLast((entry) => entry.index < here.index && entry.depth < here.depth);
	return under && index - under.index;
}

/**
 * How many entries back `path` is, if the page at `index` was opened from it, directly or by way of
 * others of the same stack. Undefined if it wasn't: it was opened by a code or a link, say.
 */
export function stepsBackTo(stack: readonly StackEntry[], index: number, path: string) {
	const here = entryAt(stack, index);
	if (!here) return undefined;
	for (const entry of stack.filter(({ index: at }) => at < here.index).toReversed()) {
		if (entry.path === path) return index - entry.index;
		if (entry.depth === 0) return undefined;
	}
	return undefined;
}
