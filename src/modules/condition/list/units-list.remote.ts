/**
 * The Connect page's list and its counts: the KPI tiles, the customer chips and the filters' counts.
 * A row per component of a unit in care, and one per unit in care without components.
 */
import { sql } from "drizzle-orm";

import { db } from "#lib/server/db/index.ts";
import { customer, customerSite, equipment, equipmentLocation } from "#lib/server/db/schema.ts";
import {
	customerFacet,
	customerRecords,
	facetOptions,
	facetOptionsInput,
	moduleValues,
	planList,
} from "#lib/server/lists/index.ts";

import { query } from "../remote-functions.ts";
import { articlesById } from "../server/components.ts";
import { rowsSql, withRowJoins } from "../server/list-sql.ts";
import { component } from "../server/schema.ts";
import { thresholdsOf } from "../server/settings.ts";
import { conditionList } from "./units-list.ts";

/** A day as SQLite has it (`yyyy-mm-dd`), as a day; none for none. */
const asDay = (value: string | null) => (value ? Temporal.PlainDate.from(value) : null);

/**
 * A page of the rows (the components of the tenant's units in care, and those units without
 * components) with their condition and status, their unit's and what the other modules know of it
 * (its next visit, the modules' columns), searched, filtered and sorted as the query says (worst
 * first by default), and how many match. With the tenant's thresholds, which colour the scores,
 * and whether the tenant has maintenance's next visit.
 */
export const getConditionUnits = query(conditionList.query, async (input) => {
	const listSql = rowsSql();
	const { unit, row } = listSql;
	const [page, thresholds] = await Promise.all([
		planList(listSql, input).answer(
			withRowJoins(
				db
					.select({
						id: listSql.rowId,
						component: {
							id: component.id,
							number: component.number,
							name: component.name,
							materialId: component.materialId,
						},
						unitId: equipment.id,
						serialNumber: equipment.serialNumber,
						name: equipment.name,
						manufacturer: equipment.manufacturer,
						model: equipment.model,
						customer: { code: customer.code, name: customer.name },
						site: customerSite.name,
						location: { id: equipmentLocation.id, name: equipmentLocation.name },
						score: row.score,
						band: row.band,
						advice: row.advice,
						lastService: unit.lastService,
						nextDue: sql<string | null>`${unit.nextDue ?? sql`null`}`.mapWith(asDay),
						status: row.status,
						concern: row.concern,
					})
					.from(equipment)
					.$dynamic(),
			),
			{
				enrich: async (found) => {
					const [known, valuesOf] = await Promise.all([
						articlesById(found.flatMap((each) => each.component?.materialId ?? [])),
						moduleValues(
							listSql,
							found.map((each) => Number(each.id)),
						),
					]);
					return found.map(({ component: part, ...each }) => ({
						...each,
						id: Number(each.id),
						moduleValues: valuesOf.get(Number(each.id)) ?? {},
						// A unit's own row has none.
						component: part?.id
							? {
									id: part.id,
									number: part.number!,
									name: part.name!,
									sku: part.materialId === null ? null : (known.get(part.materialId)?.sku ?? null),
								}
							: null,
					}));
				},
			},
		),
		thresholdsOf(),
	]);
	return {
		...page,
		thresholds,
		/** Whether the tenant has maintenance's next visit. */
		hasNextDue: unit.nextDue !== null,
	};
});

/**
 * The counts of the rows that match the search and the other filters: by status (the KPI tiles),
 * by score band, and by customer (the chips, most rows first, with their names).
 */
export const getConditionCounts = query(conditionList.where, async (where) => {
	const listSql = rowsSql();
	const facets = await planList(listSql, where).facets({
		status: listSql.row.status,
		condition: listSql.row.band,
		customer: customer.code,
	});
	const customers = (await customerFacet(facets.customer)).toSorted(
		(a, b) => b.count - a.count || a.name.localeCompare(b.name),
	);
	return { ...facets, customers };
});

/**
 * The customer filter's options: customers by name or code, each with how many rows have it under
 * the list's search and other filters, most first (see `facetOptions()`); their code is the
 * filter's value.
 */
export const getConditionCustomerOptions = query(facetOptionsInput(conditionList), (input) =>
	facetOptions(rowsSql(), input, "customer", customerRecords(), { by: customer.code }),
);
