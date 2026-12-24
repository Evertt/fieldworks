/** Rounds to whole cents, halves away from zero (so a refund rounds like a charge). */
export const roundCents = (cents: number) =>
	// `|| 0`: no negative zero, which would show as "-€0.00".
	Math.sign(cents) * Math.round(Math.abs(cents)) || 0;

/**
 * The most a line's quantity and its unit price (in cents) may be: together they stay below what a
 * number holds exactly (2^53), in whole hundredths of a unit, so no amount is off by a cent.
 */
export const MAX_QUANTITY = 1_000_000;
export const MAX_UNIT_PRICE = 90_000_000;

/** Whether a quantity is a whole number of hundredths, the finest `lineAmount()` counts. */
export const isHundredths = (quantity: number) => Math.round(quantity * 100) / 100 === quantity;

/**
 * A line's amount in cents: quantity × unit price (or cost, or rate), halves away from zero. The one
 * way to calculate it. It multiplies whole hundredths of a unit, as 0.29 × 50 is
 * 14.499999999999998 in floating point, not the 14.5 that rounds to 15. What goes in is checked by
 * `quantity()` and `unitPrice()` (`#lib/schema.ts`): two decimals, and no more than the maxima above. In SQL: `lineAmountSql()` (`#lib/server/amounts.ts`).
 */
export const lineAmount = (quantity: number, unitPrice: number) =>
	roundCents((roundCents(quantity * 100) * unitPrice) / 100);

/** The VAT on `subtotal` (in cents) at `rate` percent. */
export const vatOf = (subtotal: number, rate: number) => roundCents((subtotal * rate) / 100);
