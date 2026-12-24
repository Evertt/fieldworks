/** A quotation's line as the editor keeps it while it's typed: its price in euros, a number empty while its field is. */
import type { Line } from "./model.ts";

export interface LineRow {
	kind: Line["kind"];
	materialId: string;
	description: string;
	quantity: number | null;
	unitPrice: number | null;
	vat: number | null;
	optional: boolean;
}

/** What a new line of a kind costs, in euros, until something else is typed. */
export const startingPrice = (kind: Line["kind"]) => (kind === "labour" ? 85 : 0);

export const newLineRow = (): LineRow => ({
	kind: "labour",
	materialId: "",
	description: "",
	quantity: 1,
	unitPrice: startingPrice("labour"),
	vat: 21,
	optional: false,
});

export const lineRow = ({ materialId, unitPrice, ...line }: Line): LineRow => ({
	...line,
	materialId: materialId ? String(materialId) : "",
	unitPrice: unitPrice / 100,
});
