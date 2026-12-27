/**
 * An order's work order (werkbon) as it prints: the order, its customer, its engineer, its work
 * record's units at their sites and sign-off with both signatures (`readWorkRecord()`), and every
 * checklist. The office reads any of the tenant's (`getWorkOrder`); a customer's contact their
 * customer's, with only the units at their sites (`getClientWorkOrder`).
 */
import { eq } from "drizzle-orm";

import { approvedCopy, readPrintedOrder } from "#lib/orders/server/index.ts";
import type { Viewer } from "#lib/server/access/viewer.ts";
import { currentTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";

import { checklistRecords } from "./records.ts";
import { checklist } from "./schema.ts";

/**
 * The work order of the tenant's order `number` as `viewer` may have it (`printedWorkOrder()`: the
 * office's any, a contact's their done orders' with only the units at their sites), or nothing.
 */
export async function loadWorkOrder(number: string, viewer: Viewer) {
	const read = await db.transaction(async (tx) => {
		const printed = await readPrintedOrder({ number }, viewer, tx);
		const copy = printed && (await approvedCopy(tx, printed.job, viewer, printed.record.units));
		if (copy === "restricted") return undefined;
		return (
			printed && {
				...printed,
				copy,
				checklists: copy ? [] : await checklistRecords(eq(checklist.orderId, printed.job.id), tx),
			}
		);
	});
	if (!read) return undefined;
	const { job: found, record, checklists } = read;
	const { units, sites, time, colleagues, signoff, unsigned, engineer } = record;
	const shown = new Set(units.map((unit) => unit.id));
	return {
		copy: read.copy,
		/** Whose work order it is: the tenant's. */
		organization: currentTenant().name,
		order: {
			...found,
			engineer,
			/** Who worked on it besides them, by name. */
			colleagues: colleagues.map((one) => one.name),
		},
		units,
		/** Where the work was: its units' sites, or the chosen or only site for an order without units. */
		sites,
		checklists: checklists.filter((each) => shown.has(each.unit.id)),
		/** The time registered on it. */
		time,
		photos: read.photos,
		signoff,
		unsigned,
	};
}

type Loaded = NonNullable<Awaited<ReturnType<typeof loadWorkOrder>>>;

/**
 * A work order as the page prints it: the office's, or a customer's, whose checklists say of the
 * office only that it completed them (`office: true`).
 */
export type WorkOrder = Omit<Loaded, "checklists"> & {
	checklists: (Omit<Loaded["checklists"][number], "office"> & {
		office: string | boolean | null;
	})[];
};
