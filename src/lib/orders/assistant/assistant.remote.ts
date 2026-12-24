/**
 * The planning assistant's page (`/assistant`): every report awaiting acceptance with the
 * assistant's proposal (`getTriage`, per report), and accepting the ones the planner ticked in one
 * go, each planned on its proposed engineer and slot. Any office member, as accepting is.
 */
import { and, desc, eq, isNotNull } from "drizzle-orm";
import * as v from "valibot";

import { doneOrderStatuses } from "#lib/models.ts";
import { date, recordId, time } from "#lib/schema.ts";
import { inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { customer, order, orderRequest } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";
import { forMembers } from "#lib/server/remote-functions.ts";

import { getOrder } from "../order.remote.ts";
import { orderCommitted } from "../server/hooks.ts";
import { acceptProposal } from "../server/proposals.ts";
import { listedUnitsOf } from "../server/units.ts";

/** The tenant's reports awaiting acceptance, newest first, with their customer and units. */
export const getAssistantQueue = forMembers.query(async () => {
	const rows = await db
		.select({
			id: order.id,
			number: order.number,
			description: order.description,
			priority: order.priority,
			createdAt: order.createdAt,
			customer: customer.name,
			reporterName: orderRequest.reporterName,
		})
		.from(order)
		.innerJoin(...tenantJoin(customer, order.customerId))
		.leftJoin(orderRequest, eq(orderRequest.orderId, order.id))
		.where(and(inTenant(order), eq(order.status, "awaiting_acceptance")))
		.orderBy(desc(order.createdAt));
	const units = await listedUnitsOf(rows.map((row) => row.id));
	return rows.map(({ id, ...row }) => ({
		...row,
		units: (units.get(id) ?? []).map((unit) => unit.name ?? unit.serialNumber),
	}));
});

/** How many of the latest done orders the page offers to check. */
const RECENT_CHECKS = 8;

/**
 * The tenant's latest done orders, the last finished first, with their customer: the work orders
 * the page checks (`getWorkCheck`, per order).
 */
export const getRecentWorkOrders = forMembers.query(async () =>
	db
		.select({
			number: order.number,
			description: order.description,
			completedAt: order.completedAt,
			customer: customer.name,
		})
		.from(order)
		.innerJoin(...tenantJoin(customer, order.customerId))
		.where(
			and(inTenant(order), inList(order.status, doneOrderStatuses), isNotNull(order.completedAt)),
		)
		.orderBy(desc(order.completedAt))
		.limit(RECENT_CHECKS),
);

/**
 * Accepts the ticked reports, each planned on its proposed engineer, day and time, each in its
 * own transaction: one that's refused (decided meanwhile, say) leaves the others accepted. Answers
 * the numbers accepted and refused.
 */
export const approveProposals = forMembers.command(
	v.pipe(
		v.array(
			v.object({
				number: v.string(),
				engineerId: recordId(),
				day: date(),
				time: time(),
			}),
		),
		v.maxLength(50),
	),
	async (proposals) => {
		const accepted: string[] = [];
		const refused: string[] = [];
		const reasons = new Set<string>();
		for (const { number, ...plan } of proposals) {
			try {
				await acceptProposal(number, plan);
				accepted.push(number);
				void getOrder(number).refresh();
				orderCommitted({ number });
			} catch (error) {
				if (error instanceof Refused) reasons.add(error.message);
				refused.push(number);
			}
		}
		void getAssistantQueue().refresh();
		return { accepted, refused, reasons: [...reasons] };
	},
);
