import { and, desc, eq } from "drizzle-orm";

import { recordActivity } from "#lib/server/activity/index.ts";
import { currentTenant, idInTenant, inTenant } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { Refused } from "#lib/server/refused.ts";

import { partnerLabels } from "../labels.ts";
import { choices, outcome, type Decision, type Partnership } from "../model.ts";
import { invite, localPartner, withPartner, type Partner } from "./bridge.ts";
import { partnership, partnerShare } from "./schema.ts";
import { withdrawPair } from "./shares.ts";

export async function companies() {
	return {
		code: currentTenant().slug,
		companies: await db
			.select({ id: partnership.id, name: partnership.name, state: partnership.state })
			.from(partnership)
			.where(inTenant(partnership))
			.orderBy(desc(partnership.id)),
	};
}
function log(tx: Transaction, row: Partner, state: Partnership) {
	return recordActivity(tx, {
		subject: { type: "partnership", id: row.id, label: row.name },
		action: state === "sent" || state === "received" ? "created" : "updated",
		note: partnerLabels.label("partnership", state),
	});
}
async function add(
	tx: Transaction,
	peer: string,
	name: string,
	key: string,
	state: "sent" | "received",
) {
	const rows = await tx
		.select({ state: partnership.state })
		.from(partnership)
		.where(and(inTenant(partnership), eq(partnership.peer, peer)));
	if (rows.some((row) => choices(row.state).length)) throw new Refused(m.partnerships_duplicate());
	const [row] = await tx
		.insert(partnership)
		.values({ organizationId: currentTenant().organizationId, peer, name, key, state })
		.returning();
	await log(tx, row, state);
}
export function request(code: string) {
	return db.transaction(async (tx) => {
		const key = crypto.randomUUID();
		const target = await invite(tx, code, (peer, name) => add(tx, peer, name, key, "received"));
		await add(tx, target.id, target.name, key, "sent");
	});
}
async function setState(tx: Transaction, row: Partner, state: Partnership) {
	await tx.update(partnership).set({ state }).where(idInTenant(partnership, row.id));
	await log(tx, row, state);
}
export function decide(id: number, action: Decision) {
	return db.transaction(async (tx) => {
		const local = await localPartner(tx, id);
		if (!choices(local.state).includes(action)) throw new Refused(m.partnerships_invalid());
		if (action === "end") {
			const pending = await tx
				.select()
				.from(partnerShare)
				.where(
					and(
						inTenant(partnerShare),
						eq(partnerShare.partnerId, id),
						eq(partnerShare.status, "awaiting_acceptance"),
					),
				);
			for (const share of pending) await withdrawPair(tx, share);
		}
		await withPartner(tx, id, (other) => setState(tx, other, outcome[action]));
		await setState(tx, local, outcome[action]);
	});
}
