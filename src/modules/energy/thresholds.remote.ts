/**
 * A site's zone thresholds ("Energie-alerts per zone"): every member sees them, with each zone's
 * state now; only managers change them, a zone at a time.
 */
import { and, eq } from "drizzle-orm";

import { recordId } from "#lib/schema.ts";
import { editVersion } from "#lib/server/activity/version.ts";
import { inTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";

import { thresholdSchema } from "./form/threshold-schema.ts";
import { forManagers, query } from "./remote-functions.ts";
import { loadSite, periodRanges, zoneFigures } from "./server/figures.ts";
import { energyZone } from "./server/schema.ts";
import { saveThreshold } from "./server/thresholds.ts";

/** The site's zones with their thresholds and state now. */
export const getEnergyThresholds = query(recordId(), async (id) => {
	const site = await loadSite(id);
	const versions = await db
		.select({ id: energyZone.id, version: editVersion("energy_threshold", energyZone.id) })
		.from(energyZone)
		.where(and(inTenant(energyZone), eq(energyZone.energySiteId, id)));
	const now = Temporal.Now.instant();
	const [{ zones }] = await zoneFigures(
		[{ site, ranges: periodRanges("day", site.timeZone, now) }],
		now,
	);
	const byId = new Map(versions.map((row) => [row.id, row.version]));
	return { site, zones: zones.map((zone) => ({ ...zone, version: byId.get(zone.id) ?? 0 })) };
});

/** Saves a zone's thresholds (made with them if it had none). */
export const saveEnergyThreshold = forManagers.form(thresholdSchema, (input) =>
	saveThreshold(input),
);
