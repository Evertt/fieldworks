/**
 * Where the demo's engineers last were: at the site of one of their visits, as if they opened their
 * work there. Not everyone has answered yet; the demo's own engineer hasn't, so they're asked.
 */
import { and, asc, eq, isNotNull } from "drizzle-orm";

import { customerSite, engineer, order, orderUnit, equipment } from "#lib/server/db/schema.ts";
import { now } from "#lib/server/db/seed/clock.ts";
import { defineSeed } from "#lib/server/db/seed/module-seed.ts";
import { toMoment } from "#lib/server/db/seed/temporal.ts";

import { engineerPosition } from "./schema.ts";

export default defineSeed({
	async run({ tx, tenants }) {
		for (const { id: organizationId } of tenants) {
			// The demo's engineer: `linkDemoEngineer()` gives the account to the first.
			const [own] = await tx
				.select({ id: engineer.id })
				.from(engineer)
				.where(and(eq(engineer.organizationId, organizationId), eq(engineer.active, true)))
				.orderBy(asc(engineer.id))
				.limit(1);
			const visits = await tx
				.selectDistinct({
					engineerId: engineer.id,
					latitude: customerSite.latitude,
					longitude: customerSite.longitude,
				})
				.from(order)
				.innerJoin(engineer, eq(engineer.id, order.engineerId))
				.innerJoin(orderUnit, eq(orderUnit.orderId, order.id))
				.innerJoin(equipment, eq(equipment.id, orderUnit.equipmentId))
				.innerJoin(customerSite, eq(customerSite.id, equipment.siteId))
				.where(
					and(
						eq(order.organizationId, organizationId),
						eq(engineer.active, true),
						isNotNull(customerSite.latitude),
					),
				)
				.orderBy(asc(engineer.id), asc(customerSite.latitude));
			const seen = new Map(visits.map((visit) => [visit.engineerId, visit]));
			seen.delete(own?.id);
			const rows = [...seen.values()].slice(0, 5).map((visit, i) => ({
				...visit,
				organizationId,
				shares: true,
				at: toMoment(new Date(now.getTime() - (i * 47 + 6) * 60_000)),
			}));
			if (rows.length) await tx.insert(engineerPosition).values(rows);
		}
	},
});
