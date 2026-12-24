import { and, desc, eq } from "drizzle-orm";

import { orderSubject } from "#lib/activity/index.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { currentTenant, inTenant } from "#lib/server/auth/index.ts";
import { db, type Runner } from "#lib/server/db/index.ts";
import { order, orderMessage } from "#lib/server/db/schema.ts";

import { orderByNumber } from "./lookup.ts";

async function accessible(runner: Runner, number: string, mode: "read" | "change") {
	const scope = await visibleOrNone("order", mode);
	return orderByNumber(number, (where) =>
		runner.select({ id: order.id, number: order.number }).from(order).where(and(where, scope)),
	);
}

export async function orderThread(number: string) {
	return db.transaction(async (tx) => {
		const owner = await accessible(tx, number, "read");
		const messages = await tx
			.select({
				id: orderMessage.id,
				name: orderMessage.author,
				field: orderMessage.field,
				text: orderMessage.text,
				at: orderMessage.createdAt,
			})
			.from(orderMessage)
			.where(and(inTenant(orderMessage), eq(orderMessage.orderId, owner.id)))
			.orderBy(desc(orderMessage.id));
		return { orderId: owner.id, messages };
	});
}

export async function postMessage(input: { number: string; text: string }, field: boolean) {
	const { organizationId, user } = currentTenant();
	await db.transaction(async (tx) => {
		const found = await accessible(tx, input.number, "change");
		await tx
			.insert(orderMessage)
			.values({ organizationId, orderId: found.id, author: user.name, field, text: input.text });
		// Only the order and direction enter the change feed and bells. Text stays in the private thread.
		await recordActivity(tx, {
			action: field ? "field_message" : "office_message",
			subject: orderSubject(found),
		});
	});
}
