/** A purchase order's line as its dialog keeps it while it's typed: its cost in euros, a number empty while its field is. */
export interface LineRow {
	materialId: string;
	quantity: number | null;
	unitCost: number | null;
}

/** A line to start with: a material, how much of it and what each costs, in cents. */
export interface StartingLine {
	materialId: number;
	quantity: number;
	unitCost: number;
}

export const newLineRow = (): LineRow => ({ materialId: "", quantity: 1, unitCost: 0 });

export const lineRow = ({ materialId, quantity, unitCost }: StartingLine): LineRow => ({
	materialId: String(materialId),
	quantity,
	unitCost: unitCost / 100,
});
