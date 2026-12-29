import type { PhotoPoint } from "../extensions.ts";
import type { OrderPhoto } from "../photos.ts";

/** Keep capture order and numbering. Compare only an unambiguous pair at the same source. */
export function photoGroups(photos: readonly OrderPhoto[], points: readonly PhotoPoint[] = []) {
	const entries = photos.map((photo, index) => ({
		photo,
		index,
		point: photo.point ?? points.find((p) => p.photoIds.includes(photo.id)),
	}));
	const sources = Map.groupBy(entries, ({ photo, point }) =>
		[photo.internal, photo.unitId, point?.id].join("/"),
	);
	return [...sources].flatMap(([key, items]) => {
		const before = items.filter(({ photo }) => photo.phase === "before");
		const after = items.filter(({ photo }) => photo.phase === "after");
		if (!items[0].photo.unitId || before.length !== 1 || after.length !== 1) {
			return [{ key, items, pair: false }];
		}
		const other = items.filter(({ photo }) => !photo.phase);
		return [
			{ key: key + "/pair", items: [before[0], after[0]], pair: true },
			...(other.length ? [{ key, items: other, pair: false }] : []),
		];
	});
}
