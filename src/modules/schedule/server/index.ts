import { and } from "drizzle-orm";

import { engineersOwn, engineerOrders, tenantJoin, inTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { order } from "#lib/server/db/schema.ts";
import { contribute, defineServerModule } from "#lib/server/extensions.ts";
import { visitSequence } from "#lib/shells/engineer/extensions.ts";

import { scheduleStop as stop } from "./schema.ts";

export default defineServerModule("schedule", [
	contribute(visitSequence, async (ids) =>
		db
			.select({ orderId: stop.orderId, day: stop.day, position: stop.position })
			.from(stop)
			.innerJoin(...tenantJoin(order, stop.orderId))
			.where(
				and(
					inTenant(stop),
					await engineersOwn(stop.engineerId),
					await engineerOrders(),
					inList(stop.orderId, ids),
				),
			),
	),
]);
