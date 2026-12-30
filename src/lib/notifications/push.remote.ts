/**
 * Turning push messages (`#lib/server/push/`) on and off in the browser someone is in, for
 * themselves: whatever their role, in the organization they're working in.
 */
import { getRequestEvent } from "$app/server";
import { error } from "@sveltejs/kit";
import * as v from "valibot";

import { brand } from "#lib/brand.ts";
import { m } from "#lib/paraglide/messages.js";
import { getLocale } from "#lib/paraglide/runtime.js";
import { currentUser } from "#lib/server/auth/index.ts";
import {
	isPushEndpoint,
	ownSubscription,
	pushPublicKey,
	sendPush,
	subscribe,
	unsubscribe,
} from "#lib/server/push/index.ts";
import { forAnyRole } from "#lib/server/remote-functions.ts";

const endpoint = v.pipe(v.string(), v.maxLength(2000), v.check(isPushEndpoint));
/** Bytes as base64url, `length` characters of it. */
const key = (length: number) => v.pipe(v.string(), v.length(length), v.regex(/^[\w-]+$/));

/** The key a browser subscribes with (null: this server sends no push), and who's asking. */
export const getPushSettings = forAnyRole.query(() => ({
	publicKey: pushPublicKey,
	userId: currentUser().id,
}));

export const subscribeToPush = forAnyRole.command(
	v.object({ endpoint, keys: v.object({ p256dh: key(87), auth: key(22) }) }),
	async ({ endpoint, keys }) => {
		await subscribe({ endpoint, ...keys }, getRequestEvent().locals.session!.id, getLocale());
	},
);

export const unsubscribeFromPush = forAnyRole.command(endpoint, async (address) => {
	await unsubscribe(address);
});

/** Sends the browser at `endpoint` a message, to see that they arrive. */
export const testPush = forAnyRole.command(endpoint, async (address) => {
	const subscription = await ownSubscription(address);
	const send = () =>
		subscription &&
		sendPush(subscription, {
			title: m.common_push_test_title(),
			body: m.common_push_test_body({ app: brand.name }),
			path: "/",
			// Its own each time: one that takes another's place shows no new banner.
			tag: `test-${Date.now()}`,
			locale: getLocale(),
		});
	let sent = await send();
	// Google's service doesn't know a browser yet for a moment after it subscribed.
	if (sent === "gone") {
		await new Promise((done) => setTimeout(done, 2000));
		sent = await send();
	}
	if (sent !== "sent") error(404, m.common_push_gone());
});
