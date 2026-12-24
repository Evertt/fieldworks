import { and, asc, eq, gte } from "drizzle-orm";

import { order } from "#lib/server/db/schema.ts";
import { now } from "#lib/server/db/seed/clock.ts";
import { defineSeed } from "#lib/server/db/seed/module-seed.ts";
import { toMoment } from "#lib/server/db/seed/temporal.ts";

import { trip, tripStop } from "./schema.ts";
export default defineSeed({
	async run({ tx, tenants }) {
		for (const { id: organizationId } of tenants) {
			const jobs = await tx
				.select({ orderId: order.id, at: order.scheduledFor })
				.from(order)
				.where(
					and(
						eq(order.organizationId, organizationId),
						eq(order.status, "scheduled"),
						gte(order.scheduledFor, toMoment(now)),
					),
				)
				.orderBy(asc(order.scheduledFor))
				.limit(12);
			const first = jobs[0];
			if (!first?.at) continue;
			const later = jobs.find(
				(job) => job.at && job.at.epochMilliseconds - first.at!.epochMilliseconds >= 3600000,
			);
			const stops = later ? [first, later] : [first];
			const [created] = await tx
				.insert(trip)
				.values({
					organizationId,
					description: "Serviceronde met extra hulp",
					required: 2,
					stopCount: stops.length,
				})
				.returning();
			await tx.insert(tripStop).values(
				stops.map(({ orderId }, i) => ({
					organizationId,
					tripId: created.id,
					orderId,
					position: i + 1,
				})),
			);
		}
	},
});
