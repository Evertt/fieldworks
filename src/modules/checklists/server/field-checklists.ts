/** The engineer's checklists and the earlier findings they may see while filling them in. */
import { and, asc, desc, eq, lte, sql } from "drizzle-orm";

import { fieldActions } from "#lib/orders/index.ts";
import { findEngineerOrder } from "#lib/orders/server/index.ts";
import { doneAtCustomerOf, inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { order } from "#lib/server/db/schema.ts";

import type { EarlierFinding } from "../model.ts";
import { checklistRecords } from "./records.ts";
import { checklist, checklistResult } from "./schema.ts";

async function earlierScope(orderId: number, unitIds: number[]) {
	return and(
		inTenant(checklistResult),
		await doneAtCustomerOf({ id: orderId }),
		inList(checklist.equipmentId, unitIds),
		eq(checklist.status, "completed"),
		lte(checklist.completedAt, Temporal.Now.instant()),
	);
}

/** Only the latest checklist of each kind per unit can supply an arrival warning.
 * Rank whole checklists before looking for a rejection, even if the template changed. */
export async function latestRejections({
	orderId,
	unitIds,
	limit,
}: {
	orderId: number;
	unitIds: number[];
	limit: number;
}) {
	const results = db
		.select({
			unitId: checklist.equipmentId,
			number: order.number,
			completedAt: checklist.completedAt,
			checklistId: checklist.id,
			position: checklistResult.position,
			text: checklistResult.text,
			remark: checklistResult.remark,
			result: checklistResult.result,
			rank: sql<number>`dense_rank() over (
				partition by ${checklist.equipmentId}, ${checklist.kind}
				order by ${desc(checklist.completedAt)}, ${desc(checklist.id)}
			)`.as("rank"),
		})
		.from(checklistResult)
		.innerJoin(...tenantJoin(checklist, checklistResult.checklistId))
		.innerJoin(...tenantJoin(order, checklist.orderId))
		.where(await earlierScope(orderId, unitIds))
		.as("results");
	const points = await db
		.select()
		.from(results)
		.where(and(eq(results.rank, 1), eq(results.result, "nok")))
		.orderBy(desc(results.completedAt), desc(results.checklistId), asc(results.position))
		.limit(limit);
	return points.flatMap(({ unitId, number, completedAt, remark, text }) =>
		completedAt ? [{ unitId, number, completedAt, text: remark || text }] : [],
	);
}

/** One read for all the units, through the same scope as Earlier work. No draft or undated results. */
async function earlierFindings(tx: Transaction, orderId: number, unitIds: number[]) {
	if (!unitIds.length) return [];
	return tx
		.select({
			unitId: checklist.equipmentId,
			kind: checklist.kind,
			checklistId: checklist.id,
			id: checklistResult.id,
			completedAt: checklist.completedAt,
			templateItemId: checklistResult.templateItemId,
			text: checklistResult.text,
			result: checklistResult.result,
			remark: checklistResult.remark,
		})
		.from(checklistResult)
		.innerJoin(...tenantJoin(checklist, checklistResult.checklistId))
		.innerJoin(...tenantJoin(order, checklist.orderId))
		.where(await earlierScope(orderId, unitIds))
		.orderBy(desc(checklist.completedAt), desc(checklist.id), asc(checklistResult.position));
}

/** Read the assignment, current points and prior findings in the same snapshot. */
export const fieldChecklists = (number: string) =>
	db.transaction(async (tx) => {
		const found = await findEngineerOrder(tx, { number });
		const canChange = fieldActions(found.status).work;
		const records = await checklistRecords(eq(checklist.orderId, found.id), tx);
		const units = records
			.filter((row) => canChange && row.status === "draft")
			.map((row) => row.unit.id);
		const prior = Map.groupBy(await earlierFindings(tx, found.id, units), (row) => row.unitId);
		const checklists = records.map((record) => {
			const earlier: Record<number, EarlierFinding> = {};
			const history: EarlierFinding[] = [];
			const points = new Map(record.results.map((point) => [point.templateItemId, point.id]));
			const previous = prior.get(record.unit.id) ?? [];
			const last = previous.find((row) => row.kind === record.kind)?.checklistId;
			const seen = new Set<number>();
			for (const {
				id,
				checklistId,
				templateItemId,
				completedAt,
				text,
				result,
				remark,
			} of previous) {
				if (!completedAt || !result) continue;
				// N/A without a remark tells us nothing. A clean pass supersedes a prior rejection.
				if (result === "na" && !remark) continue;
				const point = templateItemId && points.get(templateItemId);
				if (point) {
					if (seen.has(point)) continue;
					seen.add(point);
				}
				if (result !== "nok" && !remark) continue;
				const finding = { id, completedAt, text, result, remark };
				if (point) earlier[point] = finding;
				// Unmatched findings stay with the unit's latest checklist of this kind.
				else if (checklistId === last) history.push(finding);
			}
			return { ...record, earlier, history };
		});
		return { canChange, checklists };
	});
