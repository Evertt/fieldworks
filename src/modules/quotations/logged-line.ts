/** A quotation's line as the activity log shows it. */
import { formatCents, formatNumber, formatPercent } from "#lib/i18n/index.ts";

import type { Line } from "./model.ts";

/**
 * What it's for (shortened), and what an edit may change, e.g. "Motor · 2 × €50.00 · VAT 21%": a
 * new price shows after a long description too.
 */
export function loggedLine(value: unknown) {
	const { description, quantity, unitPrice, vat, optional } = value as Line;
	return [
		description.length > 60 ? `${description.slice(0, 59)}…` : description,
		`${formatNumber(quantity)} × ${formatCents(unitPrice)}`,
		`${m.quotations_tax()} ${formatPercent(vat, { basis: "percent" })}`,
		...(optional ? [m.quotations_optional()] : []),
	].join(" · ");
}
