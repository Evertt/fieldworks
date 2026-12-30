import { toBase64Url } from "./base64url.ts";

const encode = (value: object) => toBase64Url(new TextEncoder().encode(JSON.stringify(value)));

/** A token (JWT) that says `claims`, signed with `key` (ES256): how every push service knows the server. */
export async function signToken(key: CryptoKey, header: object, claims: object) {
	const unsigned = `${encode({ alg: "ES256", ...header })}.${encode(claims)}`;
	const signature = await crypto.subtle.sign(
		{ name: "ECDSA", hash: "SHA-256" },
		key,
		new TextEncoder().encode(unsigned),
	);
	return `${unsigned}.${toBase64Url(new Uint8Array(signature))}`;
}
