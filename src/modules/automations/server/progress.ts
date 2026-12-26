/**
 * The statuses orders got: giving one (the office, an engineer on an order of theirs, an
 * automation), and reading an order's history. The people's go through `setStatus()` (`engine.ts`),
 * which sets off the automations waiting for it.
 */
import { and, desc, eq, type SQL, sql, type SQLWrapper } from "drizzle-orm";

import { orderSubject } from "#lib/activity/index.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { currentTenant, inTenant, isSystemUser, tenantJoin } from "#lib/server/auth/index.ts";
import { db, type Runner, type Transaction } from "#lib/server/db/index.ts";
import { order } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";

import { orderProgress, progressStatus } from "./schema.ts";
import { findStatus } from "./statuses.ts";

/** An order's statuses, the newest first: all, or those `where` keeps. */
export const progressOf = (orderId: number, where?: SQL, runner: Runner = db) =>
	runner
		.select({
			id: orderProgress.id,
			name: progressStatus.name,
			tone: progressStatus.tone,
			note: orderProgress.note,
			by: orderProgress.userName,
			at: orderProgress.createdAt,
		})
		.from(orderProgress)
		.innerJoin(...tenantJoin(progressStatus, orderProgress.statusId))
		.where(and(inTenant(orderProgress), eq(orderProgress.orderId, orderId), where))
		.orderBy(desc(orderProgress.id));

/**
 * The own status each order of a query on `order` has now (the last it got), as `field` says of its
 * `progress_status` row: for the orders list's column. None (`null`) for an order without one.
 */
export const currentStatus = (field: SQLWrapper) =>
	sql`(select ${field} from ${orderProgress} inner join ${progressStatus} on ${
		tenantJoin(progressStatus, orderProgress.statusId)[1]
	} where ${and(inTenant(orderProgress), eq(orderProgress.orderId, order.id))} order by ${orderProgress.id} desc limit 1)`;

/** Gives the tenant's order `to` its status `statusId`, in `tx`. The caller checked the order. */
export async function giveStatus(
	tx: Transaction,
	to: { id: number; number: string },
	{ statusId, note }: { statusId: number; note: string | null },
	by: "office" | "engineer" | "automation",
) {
	const status = await findStatus(tx, statusId);
	if (by !== "automation" && (!status.active || (by === "engineer" && !status.engineers))) {
		throw new Refused(m.automations_status_unavailable({ name: status.name }));
	}
	const { organizationId, user } = currentTenant();
	const system = isSystemUser(user);
	const [given] = await tx
		.insert(orderProgress)
		.values({
			organizationId,
			orderId: to.id,
			statusId,
			note,
			userId: system ? null : user.id,
			userName: system ? "" : user.name,
		})
		.returning({ id: orderProgress.id });
	await recordActivity(tx, {
		action: "created",
		subject: { type: "order_progress", id: given.id, label: status.name },
		parent: orderSubject(to),
		note,
	});
	return given;
}
