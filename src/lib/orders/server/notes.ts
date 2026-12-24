import { and, eq } from "drizzle-orm";

import { orderSubject } from "#lib/activity/index.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { currentTenant, inTenant, noteOwner } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { orderNote } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";

import { findEngineerOrder } from "./field.ts";

export async function writeFieldNote(
	input: { id: number; text: string },
	intent?: { owner: string; number: string; key: string },
) {
	const { organizationId, user } = currentTenant();
	const conflict = () => new Refused(m.portal_queue_conflict());
	if (intent && intent.owner !== noteOwner()) throw conflict();
	return db.transaction(async (tx) => {
		if (intent) {
			const previous = await tx.query.orderNote.findFirst({
				where: and(inTenant(orderNote), eq(orderNote.clientKey, intent.key)),
			});
			if (previous) {
				const order = await findEngineerOrder(tx, { id: input.id });
				if (
					previous.userId !== user.id ||
					previous.orderId !== order.id ||
					order.number !== intent.number ||
					previous.text !== input.text
				)
					throw conflict();
				return order.number;
			}
		}
		const found = await findEngineerOrder(tx, { id: input.id }, "note");
		if (intent && found.number !== intent.number) throw conflict();
		await tx.insert(orderNote).values({
			organizationId,
			orderId: found.id,
			userId: user.id,
			text: input.text,
			clientKey: intent?.key,
		});
		await recordActivity(tx, {
			action: "note_added",
			subject: orderSubject(found),
			note: input.text,
		});
		return found.number;
	});
}
