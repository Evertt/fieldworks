/** Both queries return lines in id order. Engineer forms never receive office prices. */
export function lineSnapshot(
	lines: readonly {
		id: number;
		materialId: number;
		quantity: number;
		locationId: number | null;
	}[],
) {
	return JSON.stringify(
		lines.map((line) => [line.id, line.materialId, line.quantity, line.locationId]),
	);
}
