/** Push messages to a browser, through its own push service (web push). */
import { mailLink } from "#lib/server/mail/index.ts";

import { encryptPush, type PushKeys } from "./encrypt.ts";
import { pushAuthorization } from "./keys.ts";
import { KEEP_FOR, type Outcome, type PushMessage, shorten, WAIT_FOR } from "./message.ts";

/** A browser's subscription: where its push service takes messages for it, and its keys. */
export interface PushAddress extends PushKeys {
	endpoint: string;
}

/**
 * The push services of the browsers there are: Apple's, Google's (Chrome, Edge on Android, …),
 * Mozilla's and Microsoft's. The endpoint comes from the browser, and the server posts to it, so it
 * mustn't be able to name any other machine.
 */
const services = [
	// (Its `api.` hosts are for apps: `apple.ts`.)
	/^(?!api\.).+\.push\.apple\.com$/,
	/^fcm\.googleapis\.com$/,
	/\.push\.services\.mozilla\.com$/,
	/\.notify\.windows\.com$/,
];

export function isBrowserAddress(endpoint: string) {
	const url = URL.parse(endpoint);
	return (
		url?.protocol === "https:" &&
		!url.port &&
		!url.username &&
		services.some((service) => service.test(url.hostname))
	);
}

/**
 * Sends `message` to one browser. Answers `"gone"` when its subscription no longer exists (the app
 * was removed, the permission withdrawn), so the caller forgets it; throws when it couldn't be sent.
 *
 * The message is a declarative one (webkit.org/blog/16535), which Safari shows by itself should the
 * service worker not; every other browser leaves it to the service worker (`src/service-worker/`).
 */
export async function sendToBrowser(address: PushAddress, message: PushMessage): Promise<Outcome> {
	if (!isBrowserAddress(address.endpoint)) return "gone";
	const { title, body, path, tag, locale } = message;
	const notification = { title, body: shorten(body), navigate: mailLink(path), tag, lang: locale };
	const response = await fetch(address.endpoint, {
		method: "POST",
		headers: {
			authorization: await pushAuthorization(new URL(address.endpoint).origin, mailLink("/")),
			"content-encoding": "aes128gcm",
			"content-type": "application/octet-stream",
			ttl: String(KEEP_FOR),
			urgency: "high",
		},
		body: await encryptPush(JSON.stringify({ web_push: 8030, notification }), address),
		redirect: "manual",
		signal: AbortSignal.timeout(WAIT_FOR),
	});
	if (response.status === 404 || response.status === 410) return "gone";
	// (Not the endpoint: who has it can't send to it, but it does tell one browser from another.)
	if (!response.ok) {
		throw new Error(`The push service answered ${response.status}: ${await response.text()}`);
	}
	return "sent";
}
