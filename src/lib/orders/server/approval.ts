import { getRequestEvent } from "$app/server";
import { and, desc, eq } from "drizzle-orm";

import type { Viewer } from "#lib/server/access/viewer.ts";
import { inTenant } from "#lib/server/auth/index.ts";
import { db, type Runner } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { orderApproval, orderCorrection } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";

import type { OrderFacts, OrderTag } from "../extensions.ts";
import type { VisitCopy } from "../visit-document.ts";
import { tagOrders } from "./hooks.ts";

export interface StoredApproval {
	customerId: number;
	siteIds: number[];
	unitIds: number[];
	copy: VisitCopy;
	result?: string;
	minutes?: number;
	correction?: { base: string; authorId: string; channel: "engineer" | "customer" };
}

export const reviewedSigning = () =>
	import.meta.env.VITE_VISIT_APPROVAL === "1" ||
	(import.meta.env.VITE_TEST_SWITCHES === "1" &&
		getRequestEvent().cookies.get("test_visit") === "1");

export async function fingerprint(input: unknown) {
	const bytes = new TextEncoder().encode(JSON.stringify(input));
	return Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString("hex");
}

/** Show the open decision wherever the office sees status, including list rows. */
export async function officeTags(orders: OrderFacts[]) {
	const ids = orders.filter((job) => job.status === "completed").map((job) => job.id);
	const [tags, waiting] = await Promise.all([
		tagOrders(orders),
		ids.length
			? db
					.select({ id: orderCorrection.orderId })
					.from(orderCorrection)
					.where(and(inTenant(orderCorrection), inList(orderCorrection.orderId, ids)))
			: [],
	]);
	const pending = new Set(waiting.map((row) => row.id));
	const tag: OrderTag = {
		tone: "warning",
		label: m.portal_correction_wait(),
		detail: m.portal_correction_hold(),
	};
	return tags.map((list, i) => (pending.has(orders[i].id) ? [tag, ...list] : list));
}

export async function refusePendingInvoice(tx: Runner, ids: number[]) {
	if (!ids.length) return;
	const pending = await tx.query.orderCorrection.findFirst({
		columns: { orderId: true },
		where: and(inTenant(orderCorrection), inList(orderCorrection.orderId, ids)),
	});
	if (pending) throw new Refused(m.portal_correction_wait());
}

/** Never infer an approval from the order status or backfill one on a legacy order. */
const latest = (orderId: number) => ({
	where: and(inTenant(orderApproval), eq(orderApproval.orderId, orderId)),
	orderBy: desc(orderApproval.id),
});

/** Only after the caller has authorized the current order. A copy cannot be
 * trimmed to a different audience without changing what the marks are under. */
export async function approvedCopy(
	runner: Runner,
	job: { id: number; customerId: number },
	reader: Viewer,
	visibleUnits?: readonly { id: number }[],
) {
	const row = await runner.query.orderApproval.findFirst({
		...latest(job.id),
		columns: { document: true },
	});
	if (!row) return null;
	return copyFor(JSON.parse(row.document) as StoredApproval, job, reader, visibleUnits);
}
export function copyFor(
	stored: StoredApproval,
	job: { customerId: number },
	reader: Viewer,
	visibleUnits?: readonly { id: number }[],
) {
	if (stored.copy.document.format !== 1 || stored.customerId !== job.customerId)
		return "restricted" as const;
	if (reader.audience === "customer") {
		const { customer, siteIds } = reader.access;
		if (
			customer.id !== stored.customerId ||
			(siteIds !== null &&
				(!stored.siteIds.length ||
					!stored.siteIds.every((id) => siteIds.includes(id)) ||
					!stored.unitIds.every((id) => visibleUnits?.some((unit) => unit.id === id))))
		)
			return "restricted" as const;
	}
	return stored.copy;
}

/** Keep the approved job intact until an explicit correction can produce a new
 * approval. Applies to old clients and office writes even if the pilot is stopped. */
export async function refuseApprovedChange(runner: Runner, id: number) {
	const row = await runner.query.orderApproval.findFirst({
		...latest(id),
		columns: { signed: true },
	});
	if (row?.signed) throw new Refused(m.portal_visit_locked());
}
