/**
 * The checklists module's part of the work order check (`orders.findings`): each rejected point
 * ("nok") of the orders' checklists, with its unit, group and the engineer's remark, and each
 * checklist's general remark for the customer, as sentences the office (and the model) reads.
 */
import { and, asc, eq } from "drizzle-orm";

import type { OrderFacts } from "#lib/orders/extensions.ts";
import { inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { equipment } from "#lib/server/db/schema.ts";

import { checklist, checklistResult } from "./schema.ts";

/** The orders' rejected checklist points and checklist remarks, by order id. */
export async function checklistFindings({
	orders,
	requested = [],
}: {
	requested?: { orderId: number; unitId?: number; pointId?: number }[];
	orders: OrderFacts[];
}): Promise<Map<number, string[]>> {
	const found = new Map<number, string[]>();
	const ids = orders.map((one) => one.id);
	if (!ids.length) return found;
	const add = (orderId: number, text: string) =>
		found.set(orderId, [...(found.get(orderId) ?? []), text]);
	const unitName = (unit: { name: string | null; serialNumber: string }) =>
		unit.name ?? unit.serialNumber;

	const [rejected, remarks] = await Promise.all([
		db
			.select({
				orderId: checklist.orderId,
				unitId: checklist.equipmentId,
				pointId: checklistResult.id,
				unit: { name: equipment.name, serialNumber: equipment.serialNumber },
				group: checklistResult.group,
				text: checklistResult.text,
				remark: checklistResult.remark,
			})
			.from(checklistResult)
			.innerJoin(...tenantJoin(checklist, checklistResult.checklistId))
			.innerJoin(...tenantJoin(equipment, checklist.equipmentId))
			.where(
				and(
					inTenant(checklistResult),
					inList(checklist.orderId, ids),
					eq(checklistResult.result, "nok"),
				),
			)
			.orderBy(asc(checklist.orderId), asc(checklist.id), asc(checklistResult.position)),
		db
			.select({
				orderId: checklist.orderId,
				unitId: checklist.equipmentId,
				unit: { name: equipment.name, serialNumber: equipment.serialNumber },
				remarks: checklist.remarks,
			})
			.from(checklist)
			.innerJoin(...tenantJoin(equipment, checklist.equipmentId))
			.where(and(inTenant(checklist), inList(checklist.orderId, ids)))
			.orderBy(asc(checklist.orderId), asc(checklist.id)),
	]);
	for (const row of rejected) {
		// An explanation can start a request for a unit without picking a checklist point.
		if (
			requested.some(
				(item) =>
					item.orderId === row.orderId &&
					(item.pointId ? item.pointId === row.pointId : item.unitId === row.unitId),
			)
		)
			continue;
		const point = row.group ? `${row.group}: ${row.text}` : row.text;
		add(
			row.orderId,
			`${unitName(row.unit)} · NOK · ${point}${row.remark ? ` (${row.remark})` : ""}`,
		);
	}
	// General remarks can repeat an already requested point without identifying it.
	for (const row of remarks) {
		if (
			requested.some(
				(item) => item.orderId === row.orderId && (!item.unitId || item.unitId === row.unitId),
			)
		)
			continue;
		if (row.remarks?.trim()) add(row.orderId, `${unitName(row.unit)} · ${row.remarks.trim()}`);
	}
	return found;
}
