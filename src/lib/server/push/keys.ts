/**
 * The key pair the server signs its push messages with (VAPID, RFC 8292), from `PUSH_KEYS`: the
 * public and the private key, base64url, with a dot between (`node scripts/push-keys.ts` makes one).
 * A browser subscribes with the public key and then takes messages signed with its private key only,
 * so another pair ends every subscription. Without `PUSH_KEYS` the app offers no push.
 */
import { PUSH_KEYS } from "$app/env/private";

import { fromBase64Url, toBase64Url } from "./base64url.ts";

const [publicKey, privateKey] = PUSH_KEYS?.split(".") ?? [];

/** The public key a browser subscribes with, or null where push is off. */
export const pushPublicKey = publicKey && privateKey ? publicKey : null;

/** How long a signed token is used again: Apple refuses a new one more often than once an hour. */
const RENEW_AFTER = 6 * 60 * 60 * 1000;
/** How long a token is valid: a day at most. */
const VALID_FOR = 12 * 60 * 60;

const tokens = new Map<string, { value: Promise<string>; madeAt: number }>();

async function sign(audience: string, subject: string) {
	const point = fromBase64Url(publicKey);
	const key = await crypto.subtle.importKey(
		"jwk",
		{
			kty: "EC",
			crv: "P-256",
			// An uncompressed point: 4, then x and y of 32 bytes each.
			x: toBase64Url(point.slice(1, 33)),
			y: toBase64Url(point.slice(33, 65)),
			d: privateKey,
		},
		{ name: "ECDSA", namedCurve: "P-256" },
		false,
		["sign"],
	);
	const part = (value: object) => toBase64Url(new TextEncoder().encode(JSON.stringify(value)));
	const claims = {
		aud: audience,
		exp: Math.floor(Date.now() / 1000) + VALID_FOR,
		sub: subject,
	};
	const unsigned = `${part({ typ: "JWT", alg: "ES256" })}.${part(claims)}`;
	const signature = await crypto.subtle.sign(
		{ name: "ECDSA", hash: "SHA-256" },
		key,
		new TextEncoder().encode(unsigned),
	);
	return `${unsigned}.${toBase64Url(new Uint8Array(signature))}`;
}

/**
 * The `Authorization` header for a message to the push service at `audience` (an origin), from the
 * app at `subject` (its address, where the service can find who runs it).
 */
export async function pushAuthorization(audience: string, subject: string) {
	let token = tokens.get(audience);
	if (!token || Date.now() - token.madeAt > RENEW_AFTER) {
		token = { value: sign(audience, subject), madeAt: Date.now() };
		tokens.set(audience, token);
	}
	return `vapid t=${await token.value}, k=${publicKey}`;
}
