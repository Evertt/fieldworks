/**
 * The engineer portal's scope: what a field engineer may reach is the tenant's orders assigned to
 * them. Every query of a `forEngineers` remote function (and a module's
 * `moduleRemote(id, "engineer")`) on orders builds its `where` from these, so another engineer's
 * order (or another tenant's) is a 404, also by a tampered id; units and locations stay the
 * tenant's for every engineer (the QR pages). Records reached through an order (a checklist, a
 * unit on an order) join it and add `engineerOrders()`.
 *
 * The signed-in engineer's id is read here only: `currentEngineer()` doesn't hand it out, so code
 * outside this folder can't compare `order.engineerId` with it by hand
 * (`src/tests/unit/lib/server/auth/engineer-scope.spec.ts` checks the rest). A record written with
 * the engineer takes them from the order it reached (`order.engineerId`).
 */
import { error } from "@sveltejs/kit";
import { and, eq, ne, or, type SQL, sql } from "drizzle-orm";
import { alias, type SQLiteColumn } from "drizzle-orm/sqlite-core";

import { doneOrderStatuses, openOrderStatuses } from "#lib/models.ts";
import type { EngineerActivity } from "#lib/notifications/extensions.ts";
import { db } from "#lib/server/db/index.ts";
import { inList, literal } from "#lib/server/db/parameters.ts";
import {
	activity,
	customerSite,
	engineer,
	equipment,
	order,
	orderSite,
	orderUnit,
} from "#lib/server/db/schema.ts";

import { idInTenant, inTenant, requireEngineer, requireTenant, tenantJoin } from "./session.ts";

/** How a request named an order: by id (a form's) or by number (the URL's). */
export type OrderRef = { id: number } | { number: string };

/**
 * For a query on `order`: the engineer `id` (or in that column) works on it, as its own or beside
 * them. The colleagues' columns are named by hand: a relational query (`db.query.order`) reads every
 * column object in its `where` as the order's own.
 */
export const isOn = (id: SQLiteColumn | SQL): SQL =>
	sql`(${order.engineerId} = ${id} or exists (select 1 from "order_colleague" as "on_it" where "on_it"."order_id" = ${order.id} and "on_it"."organization_id" = ${order.organizationId} and "on_it"."engineer_id" = ${id}))`;

/** For a query on `order`: engineer `id` works on it (`isOn()`). */
export const worksOn = (id: number): SQL => isOn(literal(id));

/**
 * For a query on `order` (from, joined or `with`): the current tenant's orders the signed-in
 * engineer works on, as the order's engineer or as a colleague (`order_colleague`). Reads the engineer itself, as `inTenant()` reads the tenant; the lookup is the
 * gate's, so it costs no query.
 */
export async function engineerOrders(): Promise<SQL> {
	const { engineer } = await requireEngineer();
	return and(inTenant(order), worksOn(engineer.id))!;
}

/**
 * For a query on a table with a unit's id (`equipmentId`): that unit is on one of the signed-in
 * engineer's orders. Narrower than the units every engineer reads (the QR pages): a module's
 * records of a unit (its door's openings) are theirs only where they work on it.
 */
export async function onEngineerOrders(equipmentId: SQLiteColumn): Promise<SQL> {
	const [, orderOfLink] = tenantJoin(order, orderUnit.orderId);
	return sql`exists (select 1 from ${orderUnit} inner join ${order} on ${orderOfLink} where ${and(
		eq(orderUnit.equipmentId, equipmentId),
		inTenant(orderUnit),
		await engineerOrders(),
	)})`;
}

/** For a query on `engineer`: the signed-in engineer's own record, which is all of them they read. */
export async function engineerSelf(): Promise<SQL> {
	const { engineer: self } = await requireEngineer();
	return idInTenant(engineer, self.id);
}

/**
 * For a query on `customerSite`: the sites of the signed-in engineer's orders, which is where they
 * see what's needed on a site (contacts, access notes). A site with a unit on one of their orders,
 * its chosen work site or, for an order without units, its customer's only site. See
 * (`readWorkRecord()`). The units and locations stay the tenant's for every engineer (the QR pages).
 */
export async function engineerSites(): Promise<SQL> {
	// This condition stands behind each of a site's on-site columns in one statement
	// (`siteColumnsWhere()`), so its tenant and engineer are written in as constants, not bound:
	// bound, they came to about 9 values a column and put a unit's read near the 100 a Durable
	// Object takes.
	const { engineer: self } = await requireEngineer();
	const organizationId = literal(requireTenant().organizationId);
	const inThisTenant = (table: { organizationId: SQLiteColumn }) =>
		sql`${table.organizationId} = ${organizationId}`;
	const mine = and(inThisTenant(order), worksOn(self.id))!;
	const [, unitOfLink] = tenantJoin(equipment, orderUnit.equipmentId);
	const otherSite = alias(customerSite, "other_site");
	const withUnit = sql`exists (select 1 from ${orderUnit} inner join ${order} on ${eq(orderUnit.orderId, order.id)} inner join ${equipment} on ${unitOfLink} where ${and(eq(equipment.siteId, customerSite.id), inThisTenant(orderUnit), mine)})`;
	const linked = sql`exists (select 1 from ${order} where ${and(
		mine,
		eq(order.customerId, customerSite.customerId),
		or(
			sql`exists (select 1 from ${orderSite} where ${and(eq(orderSite.orderId, order.id), eq(orderSite.siteId, customerSite.id), inThisTenant(orderSite))})`,
			and(
				sql`not exists (select 1 from ${orderUnit} where ${and(eq(orderUnit.orderId, order.id), inThisTenant(orderUnit))})`,
				sql`not exists (select 1 from ${customerSite} ${sql.identifier("other_site")} where ${and(eq(otherSite.customerId, customerSite.customerId), ne(otherSite.id, customerSite.id), inThisTenant(otherSite))})`,
			),
		),
	)})`;
	return and(inTenant(customerSite), or(withUnit, linked))!;
}

/** For a query on a table with an engineer's id (`engineerId`): the signed-in engineer's own rows. */
export async function engineersOwn(engineerId: SQLiteColumn): Promise<SQL> {
	const { engineer: self } = await requireEngineer();
	return eq(engineerId, self.id);
}

/**
 * For a query joined with `engineer`: `userId`, whose account a record is of, is the engineer's
 * account still (or neither has one).
 */
export const engineersAccount = (userId: SQLiteColumn): SQL => sql`${userId} is ${engineer.userId}`;

/** The signed-in engineer as the one who did what's being recorded: their id and name. */
export async function asWorker() {
	const { engineer: self } = await requireEngineer();
	return { engineerId: self.id, workerName: self.name };
}

/** Whether `id` is the signed-in engineer's own id (for who an order was taken from). */
export async function isEngineer(id: number): Promise<boolean> {
	const { engineer } = await requireEngineer();
	return engineer.id === id;
}

/** For a query on `order`: the one order `ref` names, by its id or its number. */
export const orderNamed = (ref: OrderRef): SQL =>
	"id" in ref ? eq(order.id, ref.id) : eq(order.number, ref.number);

/** The one order `ref` names, if it's one of `engineerOrders()`. */
export async function engineerOrder(ref: OrderRef): Promise<SQL> {
	return and(orderNamed(ref), await engineerOrders())!;
}

/**
 * For a query on `order`: the done orders of the customer of the engineer's own order `ref`, whoever
 * did them: what was done there before, for whoever goes there now. None if `ref` isn't theirs, or
 * isn't open any more: an old job at a customer opens nothing of what colleagues do there since. Read only, and only by `colleagueWork()` and `earlierOrders()`
 * (`#lib/orders/server`): the access registry's `order` rule stays the orders they work on.
 */
export async function doneAtCustomerOf(ref: OrderRef): Promise<SQL> {
	const mine = and(await engineerOrder(ref), inList(order.status, openOrderStatuses));
	return and(
		inTenant(order),
		inList(order.status, doneOrderStatuses),
		// The inner `order` is the engineer's, the outer the one asked about.
		sql`${order.customerId} in (select ${order.customerId} from ${order} where ${mine})`,
	)!;
}

/**
 * The one refusal: a 404 that reads the same whether the order is missing, another engineer's or
 * another tenant's, with its number when the request named it.
 */
export function engineerOrderNotFound(ref: OrderRef): never {
	error(
		404,
		"number" in ref ? m.portal_not_found({ number: ref.number }) : m.portal_not_found_plain(),
	);
}

/**
 * For the engineer's notifications (`#lib/server/notifications/`): conditions on an `activity`
 * entry about one of the tenant's orders that gave it to the signed-in engineer, took it off them,
 * or is about an order of theirs now (`theirOrders`, a condition on `order`: the access registry's
 * `visible("order")` for them, which this file can't import without a cycle). The entries record
 * the engineer as `changes.engineerId` (before, after): an assignment, a plan, the order form, a
 * creation with an engineer and a deletion of an assigned order all do.
 */
export async function engineerActivity(theirOrders: SQL): Promise<EngineerActivity> {
	const { engineer } = await requireEngineer();
	const wasColleague = (side: 0 | 1) =>
		sql`exists (select 1 from json_each(${activity.changes}, ${sql.raw(`'$.colleagueIds[${side}]'`)}) where value = ${engineer.id})`;
	/** The entry changed who works on it, and they're among them only on this side of it. */
	const engineerWas = (side: 0 | 1) =>
		sql`(json_extract(${activity.changes}, ${sql.raw(`'$.engineerId[${side}]'`)}) = ${engineer.id} or (${wasColleague(side)} and not ${wasColleague(side ? 0 : 1)}))`;
	const isOrder = sql`${activity.subjectType} = ${literal("order")}`;
	// Their orders now: `theirOrders`.
	const theirs = db
		.select({ id: order.id })
		.from(order)
		.where(and(eq(order.id, sql`cast(${activity.subjectId} as integer)`), theirOrders));
	return {
		ownPart: sql`(${activity.parentType}='engineer' and ${activity.parentId}=${String(engineer.id)})`,
		assigned: sql`(${isOrder} and ${engineerWas(1)})`,
		unassigned: sql`(${isOrder} and ${engineerWas(0)})`,
		aboutTheirOrder: sql`(${isOrder} and exists ${theirs})`,
	};
}
