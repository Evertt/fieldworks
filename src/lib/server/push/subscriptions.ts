/**
 * Which browsers and apps get push messages: only those someone turned them on in, for themselves.
 * What's said here of a browser goes for the app on a phone too.
 */
import { and, eq, max } from "drizzle-orm";

import type { Locale } from "#lib/paraglide/runtime.js";
import { currentTenant, inTenant } from "#lib/server/auth/index.ts";
import { db, type Runner } from "#lib/server/db/index.ts";
import { activity, pushSubscription } from "#lib/server/db/schema.ts";

import type { PushAddress } from "./browser.ts";

/** The newest entry of the organization's log: what's there already isn't news. */
export async function newestActivity(organizationId: string, runner: Runner = db) {
	const [row] = await runner
		.select({ id: max(activity.id) })
		.from(activity)
		.where(eq(activity.organizationId, organizationId));
	return row?.id ?? 0;
}

/**
 * Has the browser at `address` get the signed-in user's notifications in their current organization,
 * for as long as session `sessionId` lasts. A browser has one subscription: whoever had it before no
 * longer does. Turning it on again (as each visit does, `keepPush()`) loses no news in between.
 */
export async function subscribe(address: PushAddress, sessionId: string, locale: Locale) {
	const { organizationId, user } = currentTenant();
	await db.transaction(async (tx) => {
		const [before] = await tx
			.select()
			.from(pushSubscription)
			.where(eq(pushSubscription.endpoint, address.endpoint));
		const same = before?.userId === user.id && before.organizationId === organizationId;
		const { endpoint, p256dh, auth } = address;
		const values = {
			organizationId,
			userId: user.id,
			sessionId,
			endpoint,
			p256dh,
			auth,
			locale,
			lastActivityId: same ? before.lastActivityId : await newestActivity(organizationId, tx),
		};
		await tx
			.insert(pushSubscription)
			.values(values)
			.onConflictDoUpdate({ target: pushSubscription.endpoint, set: values });
	});
}

const theirs = (endpoint: string) =>
	and(
		inTenant(pushSubscription),
		eq(pushSubscription.userId, currentTenant().user.id),
		eq(pushSubscription.endpoint, endpoint),
	);

/** The signed-in user's subscription of the browser at `endpoint`, if they have it. */
export async function ownSubscription(endpoint: string) {
	const [found] = await db.select().from(pushSubscription).where(theirs(endpoint));
	return found;
}

/** The browser at `endpoint` gets nothing more, if it's the signed-in user's. */
export const unsubscribe = (endpoint: string) =>
	db.delete(pushSubscription).where(theirs(endpoint));
