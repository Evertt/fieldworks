/**
 * Whether a data table's rows are cards now, as they are on a phone (`cards.css`, which alone says
 * from which width): what's of a table's columns doesn't apply then, and a tap on a card opens it.
 */
export const rowsAreCards = (table: Element) => getComputedStyle(table).display !== "table";
