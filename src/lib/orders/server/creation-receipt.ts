import { and, eq } from "drizzle-orm";

import { currentTenant, inTenant } from "#lib/server/auth/index.ts";
import type { Transaction } from "#lib/server/db/index.ts";
import { orderCreation } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";

/** The owner also scopes the phone's unfinished form. Recheck it on every request. */
export function creationOwner() {
	const { organizationId, user } = currentTenant();
	return JSON.stringify([organizationId, user.id]);
}

export const fingerprintOf = (value: unknown) =>
	digest(new TextEncoder().encode(JSON.stringify(value)).buffer);

async function digest(bytes: ArrayBuffer) {
	return Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString("hex");
}

/**
 * Fingerprint the validated input, including the actual photo contents and order, outside
 * the transaction. Never keep a second copy of the contact, text or files in a receipt.
 */
export async function creationIntent(
	clientKey: string,
	owner: string | undefined,
	input: unknown,
	photos: readonly File[],
) {
	if (owner !== creationOwner()) throw new Refused(m.orders_creation_conflict());
	const files = await Promise.all(
		photos.map(async (file) => [file.type, await digest(await file.arrayBuffer())]),
	);
	const fingerprint = await fingerprintOf([input, files]);
	return { clientKey, fingerprint };
}

// Unwind through withStoredPhotos so the retry never leaves a second set of files.
export class AlreadyCreated extends Error {
	constructor(readonly number: string) {
		super("Order already created");
	}
}

/** Check and record in the very transaction that allocates the order number. */
export async function beginCreation(
	tx: Transaction,
	intent: Awaited<ReturnType<typeof creationIntent>>,
) {
	const { organizationId, user } = currentTenant();
	const receipt = await tx.query.orderCreation.findFirst({
		where: and(inTenant(orderCreation), eq(orderCreation.clientKey, intent.clientKey)),
	});
	if (receipt) {
		if (receipt.userId !== user.id || receipt.fingerprint !== intent.fingerprint)
			throw new Refused(m.orders_creation_conflict());
		throw new AlreadyCreated(receipt.number);
	}
	return async (number: string) => {
		await tx.insert(orderCreation).values({ ...intent, organizationId, userId: user.id, number });
	};
}
