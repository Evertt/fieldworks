/**
 * The orders list in SQL, shared by its queries (`order-list.remote.ts`) and the bulk commands that
 * act on the orders matching its filters (`order-bulk.remote.ts`). A remote file can only export
 * remote functions, so it can't be shared from there.
 */
import {
	and,
	asc,
	countDistinct,
	desc,
	eq,
	exists,
	notExists,
	or,
	sql,
	type SQL,
} from "drizzle-orm";
import { alias, type SQLiteSelect } from "drizzle-orm/sqlite-core";

import { type NumberRange, numberInRange } from "#lib/components/data-table/ranges.ts";
import { orderPriorities } from "#lib/models.ts";
import { idsInTenant, inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { customer, engineer, equipment, order, orderUnit } from "#lib/server/db/schema.ts";
import {
	anyOf,
	inDays,
	type ListSql,
	nocase,
	parseIds,
	rank,
	type RecordSource,
} from "#lib/server/lists/index.ts";

import { ordersList } from "../list/orders-list.ts";
import { plannedIn } from "./crew.ts";
import { priceOrders } from "./pricing.ts";
import { withUnitIds } from "./units.ts";

/**
 * The orders list's joins: the order's customer, its first unit (`equipment`, what the list shows
 * and sorts by; the others are asked separately, `anyUnit`) and its engineer, each scoped to the
 * tenant. Written once, for the rows, the counts, the facets and the bulk ids alike, and generic
 * over the query it joins (drizzle's `$dynamic()` pattern), so each keeps its own fields.
 */
export const withOrderJoins = <T extends SQLiteSelect>(query: T) =>
	query
		.innerJoin(...tenantJoin(customer, order.customerId))
		.leftJoin(
			orderUnit,
			and(eq(orderUnit.orderId, order.id), eq(orderUnit.position, 0), inTenant(orderUnit)),
		)
		.leftJoin(...tenantJoin(equipment, orderUnit.equipmentId))
		.leftJoin(...tenantJoin(engineer, order.engineerId));

/** Any of an order's units, apart from the first one the list joins. */
const anyLink = alias(orderUnit, "any_order_unit");
const anyUnit = alias(equipment, "any_unit");

/**
 * The order's units (those for which `condition` holds, on `anyUnit`), for a correlated subquery on
 * the list's `order`.
 */
const unitsOfOrder = <T extends SQLiteSelect>(query: T, condition?: SQL) =>
	query
		.innerJoin(...tenantJoin(anyUnit, anyLink.equipmentId))
		.where(and(eq(anyLink.orderId, order.id), inTenant(anyLink), condition));

/**
 * Whether any of the order's units has one of the serial numbers, or (`null` among them) the order
 * has no units: the new installations.
 */
function withUnitIn(serials: readonly (string | null)[]) {
	const some = serials.filter((serial) => serial !== null);
	const subquery = () =>
		db
			.select({ one: sql`1` })
			.from(anyLink)
			.$dynamic();
	return or(
		...(some.length ? [exists(unitsOfOrder(subquery(), inList(anyUnit.serialNumber, some)))] : []),
		...(some.length < serials.length
			? [notExists(subquery().where(and(eq(anyLink.orderId, order.id), inTenant(anyLink))))]
			: []),
	);
}

/** What the search finds an order by of its units: each one's make, model, serial and name. */
const unitsText = () =>
	sql`(${unitsOfOrder(
		db
			.select({
				text: sql`group_concat(${anyUnit.manufacturer} || ' ' || ${anyUnit.model} || ' ' || ${anyUnit.serialNumber} || ' ' || coalesce(${anyUnit.name}, ''), ' ')`,
			})
			.from(anyLink)
			.$dynamic(),
	)})`;

/**
 * How many of the orders matching `where` have each unit (by serial number) among their units, for
 * the counts in the list's filter by unit (`facetOptions()`'s `count`): an order counts for each of
 * its units, and those without units under `null`.
 */
export const unitCounts = (where: SQL | undefined) =>
	withOrderJoins(
		db
			.select({
				value: sql<string | null>`${anyUnit.serialNumber}`.as("value"),
				count: countDistinct(order.id).as("count"),
			})
			.from(order)
			.$dynamic(),
	)
		.leftJoin(anyLink, and(eq(anyLink.orderId, order.id), inTenant(anyLink)))
		.leftJoin(...tenantJoin(anyUnit, anyLink.equipmentId))
		.where(where)
		.groupBy(anyUnit.serialNumber);

/** The tenant's orders, newest first, for the office's search: found as the list finds them, or by what's to be done. */
export const orderRecords = (): RecordSource => {
	const { from, scope, search } = ordersSql();
	return {
		from,
		scope,
		value: order.number,
		label: order.number,
		detail: sql`${customer.name} || ' · ' || ${order.description}`,
		search: [...search, order.description],
		sort: [desc(order.createdAt), desc(order.id)],
	};
};

/**
 * The tenant's engineers, for the list's engineer filter (`facetOptions()`): by name; their id is
 * the filter's value (`?engineer=12`).
 */
export const engineerRecords = (): RecordSource => ({
	from: (fields) => db.select(fields).from(engineer).$dynamic(),
	scope: () => inTenant(engineer),
	value: engineer.id,
	label: engineer.name,
	search: [engineer.name],
	sort: [nocase(engineer.name), asc(engineer.id)],
	parse: parseIds,
});

/**
 * The tenant's units, for the list's filter by unit (`facetOptions()`): named as the list shows
 * them (their own name first, if they have one, then manufacturer and model), with their serial
 * number, which is the filter's value; searched by any of those.
 */
export const unitRecords = (): RecordSource => {
	// Without the separators an imported unit without a make (or name) would leave.
	const name = sql`trim(coalesce(${equipment.name}, '') || ' · ' || ${equipment.manufacturer} || ' ' || ${equipment.model}, ' ·')`;
	return {
		from: (fields) => db.select(fields).from(equipment).$dynamic(),
		scope: () => inTenant(equipment),
		value: equipment.serialNumber,
		label: name,
		detail: equipment.serialNumber,
		search: [equipment.serialNumber, equipment.name, equipment.manufacturer, equipment.model],
		sort: [nocase(name), asc(equipment.id)],
	};
};

/**
 * Of the orders `ids`, those whose total is in any of `ranges` (in cents). A total isn't in the
 * database: it's what `priceOrders()` makes of the order with the tenant's modules (materials'
 * costs, what a contract includes), as the list shows it, so it's priced here the same way, from
 * the same facts as the list's rows, rather than worked out again in SQL.
 */
async function withTotalIn(ranges: readonly (NumberRange | null)[], ids: number[]) {
	if (!ids.length) return [];
	const orders = await withUnitIds(
		await db
			.select({
				id: order.id,
				type: order.type,
				status: order.status,
				createdAt: order.createdAt,
				laborHours: order.laborHours,
				hourlyRate: engineer.hourlyRate,
			})
			.from(order)
			.leftJoin(...tenantJoin(engineer, order.engineerId))
			.where(idsInTenant(order, ids)),
	);
	const prices = await priceOrders(orders);
	return orders
		.filter((_, i) => ranges.some((range) => range && numberInRange(prices[i].total, range)))
		.map((row) => row.id);
}

/**
 * The orders list's columns in SQL, checked against its definition (`ordersList`). Call it for
 * each request, not at module scope: `inTenant()` reads the request.
 */
export const ordersSql = (): ListSql<typeof ordersList.columns> => ({
	list: ordersList,
	from: (fields) => withOrderJoins(db.select(fields).from(order).$dynamic()),
	columns: {
		number: { sort: order.number },
		customer: {
			sort: nocase(customer.name),
			filter: (codes) => inList(customer.code, codes),
			group: customer.code,
		},
		// By the first unit, as the column shows it (its name, or its manufacturer and model, as the
		// equipment list sorts); any of the units' serial numbers filters.
		equipment: {
			sort: [
				nocase(sql`coalesce(${equipment.name}, ${equipment.manufacturer})`),
				nocase(equipment.model),
			],
			nullsLast: true,
			// `null` among the serial numbers: the new installations.
			filter: withUnitIn,
		},
		type: {
			sort: order.type,
			filter: (types) => inList(order.type, types),
			group: order.type,
		},
		status: {
			sort: order.status,
			filter: (statuses) => inList(order.status, statuses),
			group: order.status,
		},
		// By urgency rather than alphabetically.
		priority: {
			sort: rank(order.priority, orderPriorities),
			filter: (priorities) => inList(order.priority, priorities),
			group: order.priority,
		},
		engineer: {
			sort: nocase(engineer.name),
			nullsLast: true,
			// `null` among the ids: the unassigned orders.
			filter: (ids) => anyOf(order.engineerId, ids),
			group: order.engineerId,
		},
		scheduledFor: {
			sort: order.scheduledFor,
			nullsLast: true,
			// On any of its days, as the board has it.
			filter: plannedIn,
		},
		createdAt: { sort: order.createdAt, filter: (ranges) => inDays(order.createdAt, ranges) },
		total: { match: withTotalIn },
	},
	search: [
		order.number,
		order.customerReference,
		order.purchaseNumber,
		customer.name,
		customer.code,
		unitsText(),
		engineer.name,
	],
	id: order.id,
	scope: () => inTenant(order),
});
