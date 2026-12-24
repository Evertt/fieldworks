import { and, eq } from "drizzle-orm";

import { orderSubject } from "#lib/activity/index.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { idInTenant, inTenant } from "#lib/server/auth/index.ts";
import type { Runner, Transaction } from "#lib/server/db/index.ts";
import { order } from "#lib/server/db/schema.ts";
import { orNotFound } from "#lib/server/records.ts";

import { closed, type Brief } from "../model.ts";
import { localPartner, type Share } from "./bridge.ts";
import { partnerShare } from "./schema.ts";

/** A shared calendar day must survive edits from a different browser zone. */
export const partnerZone = "Europe/Amsterdam";
export type Job = typeof order.$inferSelect;
export function briefOf(job: Job): Brief {
	return {
		description: job.description,
		priority: job.priority,
		day: job.scheduledFor
			? job.scheduledFor.toZonedDateTimeISO(partnerZone).toPlainDate().toString()
			: null,
	};
}
export async function jobById(tx: Runner, id: number) {
	return orNotFound(
		await tx.query.order.findFirst({ where: idInTenant(order, id) }),
		m.orders_not_found_plain(),
	);
}
export async function shareById(tx: Runner, id: number) {
	return orNotFound(
		await tx.query.partnerShare.findFirst({ where: idInTenant(partnerShare, id) }),
		m.common_error_not_found(),
	);
}
export function sharesOf(tx: Runner, id: number) {
	return tx
		.select()
		.from(partnerShare)
		.where(and(inTenant(partnerShare), eq(partnerShare.orderId, id)));
}
export const outstanding = (row: Share) => !row.incoming && !closed(row.status);
export async function update(
	tx: Transaction,
	row: Share,
	patch: Partial<
		Pick<
			Share,
			"status" | "day" | "conflicts" | "brief" | "result" | "selectedPhotos" | "reason" | "note"
		>
	>,
) {
	await tx.update(partnerShare).set(patch).where(idInTenant(partnerShare, row.id));
	const { name } = await localPartner(tx, row.partnerId);
	await recordActivity(tx, {
		action: "updated",
		subject: orderSubject(await jobById(tx, row.orderId)),
		note: m.partnerships_updated({ name }),
	});
}
