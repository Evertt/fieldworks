/**
 * Prints a new key pair for `PUSH_KEYS` (`src/lib/server/push/keys.ts`), without a line end, so it can
 * be piped: `node scripts/push-keys.ts | wrangler secret put PUSH_KEYS`. Make one per deployment and
 * keep it: another pair ends every subscription.
 */
const { publicKey, privateKey } = await crypto.subtle.generateKey(
	{ name: "ECDSA", namedCurve: "P-256" },
	true,
	["sign", "verify"],
);
const point = await crypto.subtle.exportKey("raw", publicKey);
const { d } = await crypto.subtle.exportKey("jwk", privateKey);
process.stdout.write(`${Buffer.from(point).toString("base64url")}.${d}`);
