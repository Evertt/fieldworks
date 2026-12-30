import { generateKeyPairSync } from "node:crypto";

import { expect, test } from "vite-plus/test";

import { applePushKey } from "./apple-push-key.ts";

const pem = generateKeyPairSync("ec", { namedCurve: "P-256" })
	.privateKey.export({ type: "pkcs8", format: "pem" })
	.toString();
const name = "AuthKey_ABC123DEFG.p8";

test("makes one value of Apple's file, its key's id and the team", async () => {
	const [team, keyId, key, ...rest] = (await applePushKey(name, pem, "TEAM123456")).split(".");
	expect([team, keyId, rest]).toEqual(["TEAM123456", "ABC123DEFG", []]);
	expect(key).toMatch(/^[A-Za-z0-9+/]+=*$/);
});

test("says what's missing, never the key", async () => {
	await expect(applePushKey(name, pem, undefined)).rejects.toThrow("--team");
	await expect(applePushKey("key.p8", pem, "TEAM123456")).rejects.toThrow("AuthKey_");
	await expect(applePushKey(name, "nonsense", "TEAM123456")).rejects.toThrow("no key of Apple's");
});
