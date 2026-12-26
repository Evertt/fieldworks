/**
 * Encrypts a push message for one browser (RFC 8291, `aes128gcm`), so the push service that passes it
 * on (Apple's, Google's, Mozilla's) can't read it. With Web Crypto only, which Node and Cloudflare both
 * have: the usual package (`web-push`) needs Node's own crypto.
 */
import { fromBase64Url } from "./base64url.ts";

/** What a browser gives with its subscription: its public key, and a secret of its own. */
export interface PushKeys {
	p256dh: string;
	auth: string;
}

/** The size of the one record a message is: more than any message. */
const RECORD_SIZE = 4096;

const text = (value: string) => new TextEncoder().encode(value);

function join(...parts: Uint8Array[]) {
	const joined = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
	let at = 0;
	for (const part of parts) {
		joined.set(part, at);
		at += part.length;
	}
	return joined;
}

async function derive(
	secret: Uint8Array<ArrayBuffer>,
	salt: Uint8Array<ArrayBuffer>,
	info: Uint8Array<ArrayBuffer>,
	length: number,
) {
	const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
	const bits = await crypto.subtle.deriveBits(
		{ name: "HKDF", hash: "SHA-256", salt, info },
		key,
		length * 8,
	);
	return new Uint8Array(bits);
}

/** `message` encrypted for the browser with `keys`: the body to post to its endpoint. */
export async function encryptPush(
	message: string,
	keys: PushKeys,
	/** The one-time key pair and salt: fresh for each message, given only by the spec. */
	once: { pair?: CryptoKeyPair; salt?: Uint8Array<ArrayBuffer> } = {},
) {
	const curve = { name: "ECDH", namedCurve: "P-256" };
	const theirs = fromBase64Url(keys.p256dh);
	const pair = once.pair ?? (await crypto.subtle.generateKey(curve, true, ["deriveBits"]));
	const salt = once.salt ?? crypto.getRandomValues(new Uint8Array(16));
	const ours = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
	const shared = await crypto.subtle.deriveBits(
		{ name: "ECDH", public: await crypto.subtle.importKey("raw", theirs, curve, false, []) },
		pair.privateKey,
		256,
	);
	const secret = await derive(
		new Uint8Array(shared),
		fromBase64Url(keys.auth),
		join(text("WebPush: info\0"), theirs, ours),
		32,
	);
	const key = await derive(secret, salt, text("Content-Encoding: aes128gcm\0"), 16);
	const iv = await derive(secret, salt, text("Content-Encoding: nonce\0"), 12);
	const sealed = await crypto.subtle.encrypt(
		{ name: "AES-GCM", iv },
		await crypto.subtle.importKey("raw", key, "AES-GCM", false, ["encrypt"]),
		// 2 marks the last (and only) record.
		join(text(message), new Uint8Array([2])),
	);
	const size = new Uint8Array(4);
	new DataView(size.buffer).setUint32(0, RECORD_SIZE);
	return join(salt, size, new Uint8Array([ours.length]), ours, new Uint8Array(sealed));
}
