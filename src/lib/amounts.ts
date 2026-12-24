/** Rounds to whole cents, halves away from zero (so a refund rounds like a charge). */
export const roundCents = (cents: number) =>
	// `|| 0`: no negative zero, which would show as "-€0.00".
	Math.sign(cents) * Math.round(Math.abs(cents)) || 0;

/** Whether a quantity has at most two decimals, the finest `lineAmount()` counts. */
export const isHundredths = (quantity: number) => {
	const hundredths = quantity * 100;
	return Math.abs(hundredths - Math.round(hundredths)) < 1e-6;
};

/**
 * A line's amount in cents: quantity × unit price (or cost, or rate), halves away from zero. The one
 * way to calculate it. It multiplies whole hundredths of a unit, as 0.29 × 50 is
 * 14.499999999999998 in floating point, not the 14.5 that rounds to 15. A quantity has at most two
 * decimals (`quantity()` in `#lib/schema.ts`). In SQL: `lineAmountSql()` (`#lib/server/amounts.ts`).
 */
export const lineAmount = (quantity: number, unitPrice: number) =>
	roundCents((roundCents(quantity * 100) * unitPrice) / 100);

/** The VAT on `subtotal` (in cents) at `rate` percent. */
export const vatOf = (subtotal: number, rate: number) => roundCents((subtotal * rate) / 100);
