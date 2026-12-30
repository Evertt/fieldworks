/**
 * Prints the value of `APPLE_PUSH_KEY` (`src/lib/server/push/apple.ts`) for a key Apple gave, without a
 * line end, so it can be piped and is never on screen:
 *
 *     node scripts/apple-push-key.ts ~/Downloads/AuthKey_ABC123DEFG.p8 --team 2KD8R3DHVQ | wrangler secret put APPLE_PUSH_KEY
 */
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { parseArgs } from "node:util";

/** `<team id>.<key id>.<the key, base64>`: the key's id is in the name Apple gave its file. */
export async function applePushKey(name: string, pem: string, team: string | undefined) {
	if (!team || !/^[A-Z0-9]{10}$/.test(team)) {
		throw new Error("Pass --team with the ten characters of your Apple team's id.");
	}
	const keyId = /^AuthKey_([A-Z0-9]{10})\.p8$/.exec(name)?.[1];
	if (!keyId) throw new Error(`${name} isn't named as Apple does: AuthKey_<ten characters>.p8.`);
	const key = pem.replaceAll(/-----[A-Z ]+-----|\s/g, "");
	const curve = { name: "ECDSA", namedCurve: "P-256" };
	await crypto.subtle
		.importKey("pkcs8", Buffer.from(key, "base64"), curve, false, ["sign"])
		.catch(() => {
			throw new Error(`${name} holds no key of Apple's.`);
		});
	return `${team}.${keyId}.${key}`;
}

if (import.meta.main) {
	const { positionals, values } = parseArgs({
		allowPositionals: true,
		options: { team: { type: "string" } },
	});
	if (positionals.length !== 1) {
		throw new Error("Usage: node scripts/apple-push-key.ts <AuthKey_….p8> --team <team id>");
	}
	const [file] = positionals;
	process.stdout.write(await applePushKey(basename(file), readFileSync(file, "utf8"), values.team));
}
