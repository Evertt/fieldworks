/**
 * Who may read and change the transport module's records (`#lib/server/access/`, contributed in
 * `server/index.ts`). Trips and pallets are the office's (planners and warehouse); a driver, in the
 * engineer portal, reads and changes only the trips they drive.
 */
import { sql } from "drizzle-orm";

import { type AccessRule, rows } from "#lib/server/access/rules.ts";
import { engineerSelf, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { engineer } from "#lib/server/db/schema.ts";

import type { transportSubjects } from "../activity.ts";
import { transportDriver, transportPallet, transportTrip } from "./schema.ts";

/** For a query on `transport_trip`: the trips the signed-in driver drives. */
export async function driverTrips() {
	const mine = db
		.select({ id: transportDriver.id })
		.from(transportDriver)
		.innerJoin(...tenantJoin(engineer, transportDriver.engineerId))
		.where(await engineerSelf());
	return sql`${transportTrip.driverId} in ${mine}`;
}

export const transportAccess = {
	transport_trip: rows(
		transportTrip,
		transportTrip.id,
		{ office: true, engineer: driverTrips },
		{ change: { office: true, engineer: driverTrips } },
	),
	transport_pallet: rows(transportPallet, transportPallet.id, { office: true }),
} satisfies Record<keyof typeof transportSubjects, AccessRule>;
