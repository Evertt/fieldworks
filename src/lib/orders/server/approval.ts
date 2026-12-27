import { and, desc, eq } from "drizzle-orm";

import type { Viewer } from "#lib/server/access/viewer.ts";
import { inTenant } from "#lib/server/auth/index.ts";
import type { Runner } from "#lib/server/db/index.ts";
import { orderApproval } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";

import type { VisitCopy } from "../visit-document.ts";

export interface StoredApproval {
	customerId: number;
	siteIds: number[];
	unitIds: number[];
	copy: VisitCopy;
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
	const stored = JSON.parse(row.document) as StoredApproval;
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
