/** Which materials the portal's picker shows for what's typed, all in the browser. */
import type { DetectedBarcode } from "barcode-detector/ponyfill";

import { searchWords } from "#lib/components/data-table/search-words.ts";

interface Material {
	id: number;
	name: string;
	sku: string;
	supplierCode?: string | null;
}

/** Consider the whole frame. A URL beside the part number is ignored, two parts need a choice. */
export function scannedMaterials<T extends Material>(
	materials: readonly T[],
	frame: readonly Pick<DetectedBarcode, "rawValue" | "format">[],
) {
	const codes = new Set<string>();
	for (const { rawValue, format } of frame) {
		const code = rawValue.trim();
		if (!code || code.length > 128 || /^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(code)) continue;
		codes.add(code);
		// UPC-A and a zero-prefixed EAN-13 are the same symbol. The bundled reader reports the latter.
		if (format === "ean_13" && /^0\d{12}$/.test(code)) codes.add(code.slice(1));
		if (format === "upc_a" && /^\d{12}$/.test(code)) codes.add("0" + code);
	}
	return materials.filter(
		(item) => codes.has(item.sku) || (item.supplierCode && codes.has(item.supplierCode)),
	);
}

/** How many are shown at a time: more doesn't help on a phone, typing on does. */
export const SHOWN = 50;

/**
 * The materials whose name, SKU or supplier barcode has every word of `text`, those `first` holds for (what's in the
 * engineer's own van) before the rest. An exact SKU always leads, even among many partial matches.
 */
export function materialsFound<T extends Material>(
	materials: readonly T[],
	text: string,
	first: (material: T) => boolean,
) {
	const words = searchWords(text.toLowerCase());
	const matches = materials.filter(({ name, sku, supplierCode }) => {
		const searched = `${name} ${sku} ${supplierCode ?? ""}`.toLowerCase();
		return words.every((word) => searched.includes(word));
	});
	const sku = text.trim().toLowerCase();
	const exact = sku ? matches.find((each) => each.sku.toLowerCase() === sku) : undefined;
	const rest = exact ? matches.filter((each) => each !== exact) : matches;
	const limit = exact ? SHOWN - 1 : SHOWN;
	const theirs = rest.filter(first).slice(0, limit);
	const others = rest.filter((each) => !first(each)).slice(0, limit - theirs.length);
	return { exact, theirs, others, more: matches.length > SHOWN };
}
