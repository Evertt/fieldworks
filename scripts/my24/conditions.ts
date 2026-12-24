import { orderTypes, orderPriorities } from "../../src/lib/models.ts";
import type { Row } from "./source.ts";

/** Translate the entire expression or none of it. Never widen a mixed OR into a partial rule. */
export function conditions(row: Row, customers: Map<string, number>) {
	const raw: unknown = JSON.parse(row.json_conditions || "[]");
	const types = new Set<string>(),
		priorities = new Set<string>(),
		ids = new Set<number>();
	if (!Array.isArray(raw)) {
		if (raw && typeof raw === "object" && !Object.keys(raw).length)
			return { types, priorities, ids };
		return null;
	}
	if (raw.length > 1 && !["and", "or"].includes(row.querymode)) return null;
	for (const clause of raw) {
		if (
			clause?.operator !== "=" ||
			typeof clause.field !== "string" ||
			typeof clause.value !== "string"
		)
			return null;
		const field = /^\{\{\s*(order_type|priority|customer_id)\s*\}\}$/.exec(clause.field)?.[1];
		const value = clause.value;
		if (field === "order_type" && orderTypes.some((t) => t === value)) types.add(value);
		else if (field === "priority" && orderPriorities.some((t) => t === value))
			priorities.add(value);
		else if (field === "customer_id" && customers.has(value)) ids.add(customers.get(value)!);
		else return null;
	}
	const sizes = [types.size, priorities.size, ids.size];
	if (row.querymode === "or" ? sizes.filter(Boolean).length > 1 : sizes.some((n) => n > 1))
		return null;
	return { types, priorities, ids };
}
