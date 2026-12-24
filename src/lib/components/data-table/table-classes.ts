/*
 * Classes the data table's cells and rows share (see `data-table.svelte` and `group-row.svelte`).
 */

// Sticky cells are opaque: the table's surface (`--data-table-surface`, the background behind
// the table) under the row's own background, which they inherit, and which `::before` paints
// again on top of that surface. That keeps hover, selection and theme colours intact. A theme
// that gives the table a background of its own sets the surface to match, e.g.
// `[--data-table-surface:var(--card)]` on `data-table`.
export const opaque =
	"bg-inherit bg-[linear-gradient(var(--data-table-surface),var(--data-table-surface))] before:absolute before:inset-0 before:-z-10 before:bg-inherit";

// Compact rows (see `density.svelte.ts`): less padding in the cells and a lower header. The scroll
// area keeps a header's height clear at the top for rows scrolled into view (see
// `row-navigation.svelte.ts`).
export const compact = {
	head: "in-data-[table-density=compact]:h-8",
	cell: "in-data-[table-density=compact]:py-1",
	area: "*:data-[slot=table-container]:scroll-pt-10 in-data-[table-density=compact]:*:data-[slot=table-container]:scroll-pt-8",
};

// A focused row (see `row-navigation.svelte.ts`) has a ring drawn over its cells, pinned ones
// included, and under the sticky header (the row itself would paint its outline under them).
export const focusRing =
	"group/row relative outline-none after:pointer-events-none after:absolute after:inset-0 after:z-15 after:hidden after:ring-2 after:ring-ring after:ring-inset focus-visible:after:block";

// On a phone (below `sm`, where nothing is pinned either) each row is a card, of the same cells:
// first the checkbox, the identifying column, the `corner` column (`meta.card`) and the row's menu
// on a line, then the other columns, two to a line, each after its label unless it's `plain`. The
// header is a line of the columns to sort by, which scrolls sideways.
export const card = {
	table: "max-sm:flex max-sm:flex-col",
	more: "max-sm:order-last max-sm:block",
	header: "max-sm:block",
	headerRow: "max-sm:flex max-sm:items-center max-sm:overflow-x-auto max-sm:[scrollbar-width:none]",
	head: "max-sm:flex max-sm:shrink-0 max-sm:items-center",
	body: "max-sm:block",
	/** `before` breaks the line after the first cells. */
	row: "max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:py-2 max-sm:before:order-1 max-sm:before:basis-full",
	/** A row of one line: a group's. */
	line: "max-sm:flex max-sm:items-center",
	/** A row of one cell: the empty state. */
	only: "max-sm:block",
	hiddenRows: "max-sm:hidden",
	/** The cells of the first line. */
	title: "max-sm:min-w-0 max-sm:flex-1 max-sm:py-1 max-sm:text-base",
	corner: "max-sm:max-w-3/5 max-sm:py-1",
	side: "max-sm:shrink-0 max-sm:py-1",
	/** The others: a value that doesn't fit after its label goes below it. */
	field:
		"max-sm:order-2 max-sm:flex max-sm:empty:hidden max-sm:w-1/2 max-sm:flex-wrap max-sm:items-baseline max-sm:gap-x-1.5 max-sm:self-start max-sm:whitespace-normal max-sm:overflow-hidden max-sm:py-1 max-sm:*:min-w-0 max-sm:*:truncate max-sm:*:justify-start max-sm:*:text-left",
	label:
		"max-sm:before:shrink-0 max-sm:before:text-xs max-sm:before:text-muted-foreground max-sm:before:content-[attr(data-label)]",
	/** Without a value there's nothing to say, unless the column has a name for that (`meta.none`). */
	empty: "max-sm:hidden",
};
