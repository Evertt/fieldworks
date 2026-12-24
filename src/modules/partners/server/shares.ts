import { orderSubject } from "#lib/activity/index.ts";
import { isOpenOrder } from "#lib/models.ts";
import { requestExternalOrder, transitionOrder } from "#lib/orders/server/index.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { currentTenant } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { Refused } from "#lib/server/refused.ts";

import { beforeDispatch, closed } from "../model.ts";
import { localPartner, opposite, type Partner, type Share, withPartner } from "./bridge.ts";
import { jobSite, match } from "./matching.ts";
import { briefOf, jobById, outstanding, shareById, sharesOf, update } from "./records.ts";
import { partnerShare } from "./schema.ts";

export function send(orderId: number, partnerId: number, message: string | null) {
	return db.transaction(async (tx) => {
		const job = await jobById(tx, orderId);
		const partner = await localPartner(tx, partnerId);
		const rows = await sharesOf(tx, orderId);
		const incoming = rows.find((row) => row.incoming);
		if (
			!isOpenOrder(job.status) ||
			partner.state !== "active" ||
			rows.some((row) => outstanding(row) && row.path.at(-1) === partner.peer) ||
			(incoming && closed(incoming.status))
		)
			throw new Refused(m.partnerships_invalid());
		const path = incoming?.path ?? [currentTenant().organizationId];
		if (path.includes(partner.peer)) throw new Refused(m.partnerships_loop());
		const site = await jobSite(tx, job.id, job.customerId);
		const brief = briefOf(job);
		const key = crypto.randomUUID();
		async function link(
			local: { id: number; number: string },
			other: Partner,
			number: string,
			incoming: boolean,
		) {
			await tx.insert(partnerShare).values({
				organizationId: currentTenant().organizationId,
				partnerId: other.id,
				orderId: local.id,
				number,
				incoming,
				key,
				path: [...path, partner.peer],
				message,
				brief,
				day: brief.day,
				conflicts: [],
				status: "awaiting_acceptance",
			});
			const name = other.name;
			await recordActivity(tx, {
				action: "updated",
				subject: orderSubject(local),
				note: incoming ? m.partnerships_received({ name }) : m.partnerships_sent({ name }),
			});
		}
		const number = await withPartner(tx, partnerId, async (other) => {
			const target = await match(tx, other.peer, site);
			const copy = await requestExternalOrder(
				tx,
				{
					...target,
					type: job.type,
					priority: job.priority,
					description: job.description,
					scheduledFor: job.scheduledFor,
				},
				other.name,
			);
			await link(copy, other, job.number, true);
			return copy.number;
		});
		await link(job, partner, number, false);
	});
}

/** Mark both sides first, so the cancellation hook cannot publish a rejection instead. */
export async function withdrawPair(tx: Transaction, row: Share) {
	if (!beforeDispatch(row.status)) throw new Refused(m.partnerships_started());
	const { name } = currentTenant();
	async function cancel(received: Share) {
		const job = await jobById(tx, received.orderId);
		// An onward assignment can be recalled only if every link is still before dispatch.
		for (const next of (await sharesOf(tx, job.id)).filter(outstanding))
			await withdrawPair(tx, next);
		if (row.status === "awaiting_acceptance" && job.status !== "awaiting_acceptance")
			throw new Refused(m.partnerships_invalid());
		if (job.status === "awaiting_acceptance")
			await transitionOrder(tx, {
				verb: "reject",
				id: job.id,
				reason: m.partnerships_withdrawn_by({ name }),
			});
		else if (job.status === "quote" || job.status === "scheduled")
			await transitionOrder(tx, { verb: "set", id: job.id, to: "cancelled" });
		else throw new Refused(m.partnerships_started());
	}
	await update(tx, row, { status: "withdrawn" });
	await opposite(tx, row, async (other) => {
		await update(tx, other, { status: "withdrawn" });
		if (other.incoming) await cancel(other);
	});
	if (row.incoming) await cancel(row);
}
export function withdraw(id: number) {
	return db.transaction(async (tx) => {
		const row = await shareById(tx, id);
		if (row.incoming) throw new Refused(m.partnerships_invalid());
		await withdrawPair(tx, row);
	});
}
export function complete(id: number) {
	return db.transaction(async (tx) => {
		const row = await shareById(tx, id);
		if (
			(await sharesOf(tx, row.orderId)).some((other) => outstanding(other) && !other.result) ||
			row.incoming ||
			!row.result ||
			!isOpenOrder((await jobById(tx, row.orderId)).status)
		)
			throw new Refused(m.partnerships_invalid());
		await transitionOrder(tx, { verb: "set", id: row.orderId, to: "completed" });
	});
}
export function saveNote(id: number, note: string | null) {
	return db.transaction(async (tx) => {
		const row = await shareById(tx, id);
		if (!row.incoming || closed(row.status)) throw new Refused(m.partnerships_invalid());
		await update(tx, row, { note });
		if (row.result) await opposite(tx, row, (other) => update(tx, other, { note }));
	});
}
