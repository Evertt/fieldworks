/** Rounds to whole cents, halves away from zero (so a refund rounds like a charge). */
export const roundCents = (cents: number) =>
	// `|| 0`: no negative zero, which would show as "-€0.00".
	Math.sign(cents) * Math.round(Math.abs(cents)) || 0;

/** A line's amount in cents: quantity × unit price. */
export const lineAmount = (quantity: number, unitPrice: number) => roundCents(quantity * unitPrice);

/** The VAT on `subtotal` (in cents) at `rate` percent. */
export const vatOf = (subtotal: number, rate: number) => roundCents((subtotal * rate) / 100);
