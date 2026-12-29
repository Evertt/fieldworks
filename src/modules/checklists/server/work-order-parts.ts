/**
 * The checklists on an order's work order as a PDF (`orders.workOrderParts`): each completed one of
 * the units its reader sees, with every point's result and remark, and the advice for the customer.
 */
import { and, eq } from "drizzle-orm";

import { unitTitle } from "#lib/equipment/index.ts";
import { formatDate } from "#lib/i18n/index.ts";
import type { ServiceReportFact, WorkOrderPart } from "#lib/orders/extensions.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import type { Runner } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";

import { outcome } from "../display.ts";
import { checklistLabels } from "../labels.ts";
import { checklistRecords } from "./records.ts";
import { checklist } from "./schema.ts";

export async function checklistWorkOrderParts({
	orderId,
	unitIds,
	runner,
}: {
	orderId: number;
	unitIds: readonly number[];
	runner: Runner;
}): Promise<WorkOrderPart[]> {
	const records = await checklistRecords(
		and(
			eq(checklist.orderId, orderId),
			eq(checklist.status, "completed"),
			inList(checklist.equipmentId, unitIds),
		),
		runner,
	);
	return records.map((each) => ({
		heading: `${unitTitle(each.unit)}: ${outcome(each).label}`,
		detail: [
			each.name,
			each.norm,
			each.unit.serialNumber,
			each.validUntil && m.checklists_valid_until({ date: formatDate(each.validUntil) }),
		]
			.filter(Boolean)
			.join(" · "),
		lines: each.results.map((point) => ({
			text: point.group ? `${point.group}: ${point.text}` : point.text,
			value: point.result ? checklistLabels.label("pointResult", point.result) : "",
			remark: point.remark,
		})),
		closing: each.remarks,
	}));
}

/** Never take an unanswered inspection for a pass, or a work note for customer advice. */
export async function checklistReportFacts({
	orderId,
	runner,
}: {
	orderId: number;
	runner: Runner;
}): Promise<ServiceReportFact[]> {
	const records = await checklistRecords(
		and(eq(checklist.orderId, orderId), await visibleOrNone("checklist")),
		runner,
	);
	return records.map((each) => {
		const serial = each.unit.serialNumber;
		if (
			each.status !== "completed" ||
			!each.results.length ||
			each.results.some((point) => !point.result)
		)
			return { kind: "incomplete", serial };
		return {
			kind: "checklist",
			serial,
			outcome: outcome(each).label,
			rejected: each.results
				.filter((point) => point.result === "nok")
				.map((point) => [point.text, point.remark].filter(Boolean).join(" · ")),
			advice: each.remarks,
		};
	});
}
