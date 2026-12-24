import { and, eq, gt, lte } from "drizzle-orm";

import { db } from "#lib/server/db/index.ts";
import { verification, user } from "#lib/server/db/schema.ts";

import { auth } from "./better-auth.ts";

/** Reserve up to three attempts per rolling hour. Consuming a link never refunds a slot.
 * Expiring markers have their own namespace and contain no token or email. */
async function reserve(email: string) {
	const [found] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
	if (!found) return false;
	return db.transaction(async (tx) => {
		const now = new Date();
		const identifier = "reset-mail:" + found.id;
		const own = eq(verification.identifier, identifier);
		await tx.delete(verification).where(and(own, lte(verification.expiresAt, now)));
		const active = await tx
			.select({ id: verification.id })
			.from(verification)
			.where(and(own, gt(verification.expiresAt, now)))
			.limit(3);
		if (active.length >= 3) return false;
		await tx.insert(verification).values({
			id: crypto.randomUUID(),
			identifier,
			value: "",
			expiresAt: new Date(now.getTime() + 3600000),
		});
		return true;
	});
}

/** Neither account lookup nor mail transport is on the anonymous response path. */
export function queueReset(email: string, headers: Headers) {
	const task = reserve(email)
		.then(async (allowed) => {
			if (allowed) await auth.api.requestPasswordReset({ body: { email }, headers });
		})
		.catch(() => {
			// The underlying errors can include the recipient or the reset link.
			console.error("Password reset delivery failed");
		});
	globalThis.durableRequests?.getStore()?.waitUntil?.(task);
	return task;
}
