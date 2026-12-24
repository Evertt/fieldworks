/** The purchasing module's model: how far a purchase order is, and how it's numbered. */
import type { NumberFormat } from "#lib/numbering.ts";

/** @labels purchaseStatus */
export const purchaseStatuses = ["draft", "ordered", "received", "cancelled"] as const;
export type PurchaseStatus = (typeof purchaseStatuses)[number];

export const purchaseNumbering: NumberFormat = { prefix: "PO-", digits: 5, yearly: true };

/** What's still to come of a line; nothing once more came than was ordered. */
export const outstanding = (line: { quantity: number; received: number }) =>
	Math.max(0, Math.round((line.quantity - line.received) * 100) / 100);

/** Integer hundredths keep half-cent ties consistent with listPurchases in SQLite. */
export function lineCost(line: { quantity: number; unitCost: number }) {
	return Math.floor((Math.round(line.quantity * 100) * line.unitCost + 50) / 100);
}

/** One draft or receipt form. Imported orders may need several receipts. */
export const MAX_LINES = 50;
export function receiptBatches<T extends Parameters<typeof outstanding>[0]>(lines: readonly T[]) {
	const open = lines.filter((line) => outstanding(line) > 0);
	const batches: T[][] = [];
	for (let i = 0; i < open.length; i += MAX_LINES) batches.push(open.slice(i, i + MAX_LINES));
	return batches;
}
