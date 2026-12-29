/** The materials an engineer used on a job under way, as they save them in the portal. */
import { findEngineerOrder } from "#lib/orders/server/index.ts";
import { db } from "#lib/server/db/index.ts";
import { Refused } from "#lib/server/refused.ts";

import { lineSnapshot } from "../line-snapshot.ts";
import { changeLines, type LineInput } from "./lines.ts";
import { theirPlaces } from "./places.ts";
import { stockChanges } from "./stock.ts";

/**
 * Replaces the lines of one of the engineer's orders, as the office's order form does. A colleague's
 * van stays on the line they took from it, but it's not theirs to take more from.
 */
export const saveFieldLines = ({
	id,
	lines,
	baseline,
}: {
	id: number;
	lines: LineInput[];
	baseline?: string;
}) =>
	db.transaction(async (tx) => {
		const found = await findEngineerOrder(tx, { id }, "work");
		const own = new Set((await theirPlaces(tx)).map((place) => place.id));
		await changeLines(tx, found, lines, {
			at: ["lines"],
			permit(before) {
				if (baseline !== undefined && baseline !== lineSnapshot(before)) {
					throw new Refused({ path: ["baseline"], message: m.materials_portal_conflict() });
				}
				for (const { quantity, materialId, locationId } of stockChanges(before, lines)) {
					if (quantity <= 0 || !locationId || own.has(locationId)) continue;
					const line = lines.findLastIndex(
						(each) => each.materialId === materialId && each.locationId === locationId,
					);
					throw new Refused({
						path: ["lines", line, "locationId"],
						message: m.materials_place_not_found(),
					});
				}
			},
		});
	});
