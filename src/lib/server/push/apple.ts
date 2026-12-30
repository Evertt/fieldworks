/**
 * Push messages to the iPhone app, through Apple's push service (APNs). A brand's server sends to its
 * own app only: `APPLE_PUSH_KEY` is of the brand's Apple team, and each message names the brand's app.
 *
 * `APPLE_PUSH_KEY` is the team's id, the key's id and the key itself, with dots between
 * (`node scripts/apple-push-key.ts` makes it of the file Apple gives). Without it the app offers no
 * push.
 */
import { APPLE_PUSH_KEY } from "$app/env/private";

import { brand } from "#lib/brand.ts";

import { KEEP_FOR, type Outcome, type PushMessage, shorten, WAIT_FOR } from "./message.ts";
import { signToken } from "./token.ts";

const [team, keyId, key] = APPLE_PUSH_KEY?.split(".") ?? [];

/** Whether this server can send push messages to its brand's iPhone app. */
export const sendsToApps = !!(team && keyId && key);

/** An app's address: a build from Xcode has one at the sandbox, which knows no others. */
const device =
	/^https:\/\/api(?:\.sandbox)?\.push\.apple\.com\/3\/device\/(?:[0-9a-f]{2}){16,100}$/;

export const isAppAddress = (endpoint: string) => device.test(endpoint);

/** Apple takes a token for an hour, and refuses new ones more often than every 20 minutes. */
const RENEW_AFTER = 40 * 60 * 1000;

let token: { value: Promise<string>; madeAt: number } | undefined;

async function sign() {
	const bytes = Uint8Array.from(atob(key), (char) => char.charCodeAt(0));
	const curve = { name: "ECDSA", namedCurve: "P-256" };
	const imported = await crypto.subtle.importKey("pkcs8", bytes, curve, false, ["sign"]);
	return signToken(imported, { kid: keyId }, { iss: team, iat: Math.floor(Date.now() / 1000) });
}

function authorization() {
	if (!token || Date.now() - token.madeAt > RENEW_AFTER) {
		token = { value: sign(), madeAt: Date.now() };
	}
	return token.value;
}

interface Answer {
	status: number;
	text: string;
}

/** Apple speaks HTTP/2 only. Cloudflare's `fetch` does so by itself, Node's can't. */
async function post(endpoint: string, headers: Record<string, string>, body: string) {
	if (!globalThis.durableRequests) return postFromNode(endpoint, headers, body);
	const response = await fetch(endpoint, {
		method: "POST",
		headers,
		body,
		redirect: "manual",
		signal: AbortSignal.timeout(WAIT_FOR),
	});
	return { status: response.status, text: await response.text() };
}

async function postFromNode(endpoint: string, headers: Record<string, string>, body: string) {
	const { connect } = await import("node:http2");
	const { origin, pathname } = new URL(endpoint);
	return new Promise<Answer>((resolve, reject) => {
		const session = connect(origin);
		const signal = AbortSignal.timeout(WAIT_FOR);
		session.once("error", reject);
		const request = session.request(
			{ ":method": "POST", ":path": pathname, ...headers },
			{ signal },
		);
		let status = 0;
		let text = "";
		request.setEncoding("utf8");
		request.once("response", (answer) => (status = answer[":status"] ?? 0));
		request.on("data", (part: string) => (text += part));
		request.once("end", () => resolve({ status, text }));
		request.once("error", reject);
		request.once("close", () => {
			session.destroy();
			// (Nothing happens if it was answered.) A stream that's cancelled ends without an error.
			reject(new Error("Apple's push service closed the connection"));
		});
		request.end(body);
	});
}

function reasonIn(text: string) {
	try {
		return (JSON.parse(text) as { reason?: string }).reason;
	} catch {
		return undefined;
	}
}

/** Sends `message` to the app at `endpoint` (`isAppAddress()`); throws when it couldn't be sent. */
export async function sendToApp(endpoint: string, message: PushMessage): Promise<Outcome> {
	if (!sendsToApps) throw new Error("APPLE_PUSH_KEY isn't set");
	const { title, body, path, tag } = message;
	const { status, text } = await post(
		endpoint,
		{
			authorization: `bearer ${await authorization()}`,
			"apns-topic": brand.identifier,
			"apns-push-type": "alert",
			"apns-priority": "10",
			"apns-expiration": String(Math.floor(Date.now() / 1000) + KEEP_FOR),
			"apns-collapse-id": tag,
		},
		// The app reads `path` when it's tapped (`src-tauri/src/notifications.rs`).
		JSON.stringify({ aps: { alert: { title, body: shorten(body) }, sound: "default" }, path }),
	);
	if (status === 200) return "sent";
	const reason = reasonIn(text);
	// (An address of a build from Xcode is a bad one to the service for the released app.)
	if (status === 410 || reason === "BadDeviceToken") return "gone";
	throw new Error(`Apple's push service answered ${status}: ${reason ?? text}`);
}
