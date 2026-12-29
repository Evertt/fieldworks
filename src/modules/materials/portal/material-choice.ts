/** Which materials the portal's picker shows for what's typed, all in the browser. */
import { searchWords } from "#lib/components/data-table/search-words.ts";

/** How many are shown at a time: more doesn't help on a phone, typing on does. */
export const SHOWN = 50;

/**
 * The materials whose name or SKU has every word of `text`, those `first` holds for (what's in the
 * engineer's own van) before the rest. An exact SKU always leads, even among many partial matches.
 */
export function materialsFound<T extends { id: number; name: string; sku: string }>(
	materials: readonly T[],
	text: string,
	first: (material: T) => boolean,
) {
	const words = searchWords(text.toLowerCase());
	const matches = materials.filter(({ name, sku }) => {
		const searched = `${name} ${sku}`.toLowerCase();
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
