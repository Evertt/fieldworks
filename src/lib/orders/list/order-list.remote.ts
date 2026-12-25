import { engineerRecords } from "#lib/engineers/server/index.ts";
import { unitRecords } from "#lib/equipment/server/index.ts";
import { db } from "#lib/server/db/index.ts";
import { customer, engineer, equipment, order } from "#lib/server/db/schema.ts";
import {
	customerRecords,
	facetOptions,
	facetOptionsInput,
	moduleFacetOptions,
	moduleFacetOptionsInput,
	moduleFacets,
	moduleValues,
	planList,
} from "#lib/server/lists/index.ts";
import { forMembers } from "#lib/server/remote-functions.ts";

import { tagOrders } from "../server/hooks.ts";
import { ordersSql, unitCounts, withOrderJoins } from "../server/list-sql.ts";
import { priceOrders } from "../server/pricing.ts";
import { unitCount, withUnitIds } from "../server/units.ts";
import { ordersList } from "./orders-list.ts";

/**
 * A page of the orders list with their customer, equipment, engineer and totals, searched,
 * filtered, sorted and grouped as the query says (see `ordersList`), how many orders match in all,
 * and, when grouped, what the table needs to know of the page's groups.
 */
export const getOrders = forMembers.query(ordersList.query, (input) => {
	const listSql = ordersSql();
	return planList(listSql, input).answer(
		withOrderJoins(
			db
				.select({
					id: order.id,
					number: order.number,
					type: order.type,
					status: order.status,
					priority: order.priority,
					description: order.description,
					scheduledFor: order.scheduledFor,
					completedAt: order.completedAt,
					createdAt: order.createdAt,
					laborHours: order.laborHours,
					customer: { id: customer.id, code: customer.code, name: customer.name },
					/** The first of its units, if it has any. */
					equipment: {
						id: equipment.id,
						name: equipment.name,
						model: equipment.model,
						manufacturer: equipment.manufacturer,
						serialNumber: equipment.serialNumber,
					},
					/** How many units it's about, the first one included. */
					unitCount: unitCount(),
					engineer: { id: engineer.id, name: engineer.name, hourlyRate: engineer.hourlyRate },
				})
				.from(order)
				.$dynamic(),
		),
		{
			// The page's orders (only, with the rows around it when grouped) priced and tagged, with what
			// the tenant's modules' columns show for them.
			enrich: async (rows) => {
				const facts = (await withUnitIds(rows)).map((row) => ({
					...row,
					hourlyRate: row.engineer?.hourlyRate,
				}));
				const [prices, tags, valuesOf] = await Promise.all([
					priceOrders(facts),
					tagOrders(facts),
					moduleValues(
						listSql,
						rows.map((row) => row.id),
					),
				]);
				return rows.map((row, i) => ({
					...row,
					laborTotal: prices[i].labor,
					total: prices[i].total,
					/** From the tenant's modules, e.g. a response time about to be missed. */
					tags: tags[i],
					moduleValues: valuesOf.get(row.id) ?? {},
				}));
			},
		},
	);
});

/**
 * How many orders have each type, status and priority, for the counts in the list's filters: of
 * those matching the search and the other filters. The filters on customers, engineers and units
 * count theirs with their options (below).
 */
export const getOrderFacets = forMembers.query(ordersList.where, async (where) => {
	const listSql = ordersSql();
	const counts = await planList(listSql, where).facets({
		type: order.type,
		status: order.status,
		priority: order.priority,
		// And the tenant's modules' columns, by their ids (the type names the list's own only).
		...(moduleFacets(listSql) as Record<never, never>),
	});
	return counts as typeof counts & { readonly [moduleColumn: string]: Record<string, number> };
});

// The options of the list's filters on related records, each with how many orders have it under
// the list's search and other filters, most first (see `facetOptions()`).
const optionsInput = facetOptionsInput(ordersList);

/** Customers by name or code; their code is the filter's value (`?customer=CUST-0001`). */
export const getOrderCustomerOptions = forMembers.query(optionsInput, (input) =>
	facetOptions(ordersSql(), input, "customer", customerRecords(), { by: customer.code }),
);

/** Engineers by name, and the unassigned orders; their id is the filter's value (`?engineer=12`). */
export const getOrderEngineerOptions = forMembers.query(optionsInput, (input) =>
	facetOptions(ordersSql(), input, "engineer", engineerRecords(), {
		by: order.engineerId,
		none: true,
	}),
);

/**
 * Units by serial number, name, manufacturer or model, and the new installations (orders without
 * units); an order counts for each of its units. Their serial number is the filter's value.
 */
export const getOrderEquipmentOptions = forMembers.query(optionsInput, (input) =>
	facetOptions(ordersSql(), input, "equipment", unitRecords(), { count: unitCounts, none: true }),
);

/** The records a module's column filters on, e.g. the tenant's own statuses; by id. */
export const getOrderModuleOptions = forMembers.query(
	moduleFacetOptionsInput(ordersList),
	(input) => moduleFacetOptions(ordersSql(), input),
);
