/**
 * The planner's pages for a phone (`(planner)`): what waits for them and what goes on today, and
 * planning or making an order on the go. An order's and a customer's own data are the office's
 * (`getOrder`, `getCustomer`).
 */
import { and, asc, count, desc, eq, isNull, lt, ne, or, type SQL } from "drizzle-orm";
import * as v from "valibot";

import { dayOf, monthGrid, startOfDay } from "#lib/dates.ts";
import { engineerWorkStatuses, orderPriorities, orderTypes } from "#lib/models.ts";
import { getOrder } from "#lib/orders/remotes.ts";
import {
	colleaguesOf,
	orderByNumber,
	orderCommitted,
	orderPlan,
	quickOrder,
} from "#lib/orders/server/index.ts";
import {
	customerCode,
	hiddenInt,
	date,
	id,
	optionalDate,
	optionalId,
	optionalTime,
	text,
	textMax,
	time,
} from "#lib/schema.ts";
import { inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { customer, engineer, order } from "#lib/server/db/schema.ts";
import { inDays, searchMatch } from "#lib/server/lists/index.ts";
import { forMembers } from "#lib/server/remote-functions.ts";
import { runOperation } from "#lib/server/undo/run.ts";

/** The most orders one list shows; its count says how many there are. */
const MOST = 50;

const listColumns = {
	id: order.id,
	number: order.number,
	status: order.status,
	priority: order.priority,
	description: order.description,
	scheduledFor: order.scheduledFor,
	createdAt: order.createdAt,
	customer: { name: customer.name, city: customer.city },
	engineer: engineer.name,
	engineerId: engineer.id,
};

async function orders(where: SQL | undefined, by: SQL = asc(order.scheduledFor)) {
	const mine = and(inTenant(order), where);
	const [list, [{ total }]] = await Promise.all([
		db
			.select(listColumns)
			.from(order)
			.innerJoin(...tenantJoin(customer, order.customerId))
			.leftJoin(...tenantJoin(engineer, order.engineerId))
			.where(mine)
			.orderBy(by, asc(order.id))
			.limit(MOST),
		db
			.select({ total: count() })
			.from(order)
			.innerJoin(...tenantJoin(customer, order.customerId))
			.where(mine),
	]);
	return { list, total };
}

/**
 * What the planner has to do: the reports to accept, the accepted orders without an engineer or a
 * day, and the planned work whose day went by without it being done. The oldest first.
 */
export const getPlannerWork = forMembers.query(date(), async (today) => {
	const [accept, plan, late] = await Promise.all([
		orders(eq(order.status, "awaiting_acceptance"), asc(order.createdAt)),
		orders(
			and(
				inList(order.status, ["quote", "scheduled"]),
				or(isNull(order.scheduledFor), isNull(order.engineerId)),
			),
			asc(order.createdAt),
		),
		orders(
			and(inList(order.status, engineerWorkStatuses), lt(order.scheduledFor, startOfDay(today))),
		),
	]);
	return { accept, plan, late };
});

/** The orders planned on `day`, by time, but the cancelled ones. */
export const getPlannerDay = forMembers.query(date(), async (day) => {
	const on = day.toString();
	const planned = await db
		.select(listColumns)
		.from(order)
		.innerJoin(...tenantJoin(customer, order.customerId))
		.leftJoin(...tenantJoin(engineer, order.engineerId))
		.where(
			and(
				inTenant(order),
				inDays(order.scheduledFor, [{ from: on, to: on }]),
				ne(order.status, "cancelled"),
			),
		)
		.orderBy(asc(order.scheduledFor), asc(order.id));
	const colleagues = Map.groupBy(
		await colleaguesOf(planned.map((job) => job.id)),
		(c) => c.orderId,
	);
	return planned.flatMap((job) => [
		job,
		...(colleagues.get(job.id) ?? []).map((c) => ({ ...job, engineerId: c.id, engineer: c.name })),
	]);
});

/** How many orders are planned on each day of `day`'s month, and of the weeks it starts and ends in. */
export const getPlannerMonth = forMembers.query(date(), async (day) => {
	const { range } = monthGrid(day);
	const planned = await db
		.select({ at: order.scheduledFor })
		.from(order)
		.where(
			and(inTenant(order), inDays(order.scheduledFor, [range]), ne(order.status, "cancelled")),
		);
	const byDay = Map.groupBy(planned, ({ at }) => dayOf(at!).toString());
	return [...byDay].map(([on, { length }]) => ({ on, count: length }));
});

/** The orders whose number, customer or description has each word of `term`, the newest first. */
export const searchOrders = forMembers.query(v.pipe(v.string(), v.maxLength(100)), async (term) =>
	db
		.select(listColumns)
		.from(order)
		.innerJoin(...tenantJoin(customer, order.customerId))
		.leftJoin(...tenantJoin(engineer, order.engineerId))
		.where(
			and(
				inTenant(order),
				searchMatch(
					[order.number, order.description, order.customerReference, customer.name, customer.city],
					term,
				),
			),
		)
		.orderBy(desc(order.createdAt), desc(order.id))
		.limit(MOST),
);

/** A customer's latest orders. */
export const getCustomerWork = forMembers.query(
	customerCode(),
	async (code) => (await orders(eq(customer.code, code), desc(order.createdAt))).list,
);

/** Plans an order: who does it, on which day and at what time. Answers its Undo. */
export const planFromPhone = forMembers.form(
	v.object({
		number: v.string(),
		version: v.optional(hiddenInt()),
		engineerId: optionalId(),
		day: date(),
		time: time(),
	}),
	async ({ number, day, ...to }) => {
		const { id: orderId } = await orderByNumber(number);
		const ran = await runOperation(orderPlan, { ...to, id: orderId, day: day.toString() });
		void getOrder(number).refresh();
		orderCommitted({ number });
		return ran;
	},
);

/** Makes an order for a customer who calls, planned at once with a day and a time. */
export const orderFromPhone = forMembers.form(
	v.object({
		id: id(),
		equipmentId: v.optional(optionalId(), ""),
		type: v.picklist(orderTypes),
		priority: v.picklist(orderPriorities),
		description: v.pipe(text(m.orders_description_required), textMax(2000)),
		engineerId: optionalId(),
		day: optionalDate(),
		time: optionalTime(),
	}),
	({ id: customerId, ...input }) => quickOrder({ customerId, ...input }),
);
