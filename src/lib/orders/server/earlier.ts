/**
 * What was done for a customer before, for an engineer who works for them now: the customer's done
 * orders, whoever did them, a page at a time and each on its own, without prices. Which ones is
 * `doneAtCustomerOf()`'s, what of them the work record's `colleague` audience. Each is
 * read in one transaction, so that nothing of it is from after the order was moved elsewhere.
 */
import { and, desc, eq, sql } from "drizzle-orm";

import { doneAtCustomerOf, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { engineer, order } from "#lib/server/db/schema.ts";
import { collect } from "#lib/server/extensions.ts";
import { orNotFound } from "#lib/server/records.ts";

import { workOrderParts } from "../extensions.ts";
import { findEngineerOrder } from "./field.ts";
import { withFirstUnit } from "./units.ts";
import { colleagueWork, readWorkRecord } from "./work-record.ts";

/** How many the list shows at a time. */
const PAGE = 20;

/** What the list and the page say of the order itself. */
const columns = {
	id: order.id,
	number: order.number,
	type: order.type,
	status: order.status,
	priority: order.priority,
	description: order.description,
	/** Taken-over orders may lack the moment they were completed. */
	doneAt: sql<Temporal.Instant>`coalesce(${order.completedAt}, ${order.createdAt})`.mapWith(
		order.completedAt,
	),
};

/**
 * The done orders for the customer of the engineer's order `number`, the last done first, from the
 * one after `before` (an id): with their engineer and first unit. A 404 if `number` isn't theirs.
 */
export const earlierOrders = (number: string, before?: number) =>
	db.transaction(async (tx) => {
		await findEngineerOrder(tx, { number });
		const theirs = await doneAtCustomerOf({ number });
		const place = sql`(coalesce(${order.completedAt}, ${order.createdAt}), ${order.id})`;
		const rows = await tx
			.select({ ...columns, engineer: engineer.name })
			.from(order)
			.leftJoin(...tenantJoin(engineer, order.engineerId))
			.where(
				and(
					theirs,
					before === undefined
						? undefined
						: sql`${place} < (select coalesce(${order.completedAt}, ${order.createdAt}), ${order.id} from ${order} where ${and(eq(order.id, before), theirs)})`,
				),
			)
			.orderBy(desc(columns.doneAt), desc(order.id))
			.limit(PAGE + 1);
		const shown = rows.slice(0, PAGE);
		return {
			orders: await withFirstUnit(shown, tx),
			older: rows.length > PAGE ? shown[PAGE - 1].id : null,
		};
	});

/**
 * The done order `earlier` for the customer of the engineer's order `number`: what was asked, its
 * units, who did it, their notes, and what the modules put on its work order (the materials used,
 * without their prices). A 404 for any other.
 */
export const earlierOrder = (number: string, earlier: string) =>
	db.transaction(async (tx) => {
		const scope = await colleagueWork({ number }, earlier);
		const [[job], record] = await Promise.all([
			tx.select(columns).from(order).where(scope.where),
			readWorkRecord(scope, tx),
		]);
		const { units, notes, engineer, colleagues, workPerformed } = orNotFound(
			record,
			m.portal_earlier_not_found(),
		);
		const unitIds = units.map((unit) => unit.id);
		const parts = await collect(workOrderParts, {
			orderId: job.id,
			unitIds,
			whole: true,
			runner: tx,
		});
		return {
			order: { ...job, units },
			workers: [engineer, ...colleagues.map(({ name }) => name)].filter((name) => name !== null),
			notes,
			workPerformed,
			parts: parts.flat(),
		};
	});
