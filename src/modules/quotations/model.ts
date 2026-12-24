import { lineAmount, vatOf } from "#lib/amounts.ts";
import type { NumberFormat } from "#lib/numbering.ts";
export const numbering: NumberFormat = { prefix: "Q-", digits: 5, yearly: true };
export const states = ["draft", "sent", "replaced", "accepted", "rejected"] as const;
export const kinds = ["material", "labour", "text"] as const;
export interface Line {
	kind: (typeof kinds)[number];
	description: string;
	materialId: number | null;
	quantity: number;
	unitPrice: number;
	vat: number;
	optional: boolean;
}
export function amounts(line: Line, discount: number) {
	const gross = lineAmount(line.quantity, line.unitPrice);
	const net = gross - vatOf(gross, discount);
	return { net, vat: vatOf(net, line.vat) };
}
export function totals(lines: Line[], discount: number, selected: number[]) {
	let net = 0,
		vat = 0;
	lines.forEach((line, i) => {
		if (line.optional && !selected.includes(i)) return;
		const value = amounts(line, discount);
		net += value.net;
		vat += value.vat;
	});
	return { net, vat, total: net + vat };
}
