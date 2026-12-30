/** A push message on its way to the iPhone app: signed for Apple, over HTTP/2, to a made-up Apple. */
import { createPublicKey, verify } from "node:crypto";
import { constants, createServer, type IncomingHttpHeaders } from "node:http2";
import type { AddressInfo } from "node:net";

import { APPLE_PUSH_KEY } from "$app/env/private";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vite-plus/test";

import { brand } from "#lib/brand.ts";
import { sendToApp } from "#lib/server/push/apple.ts";
import type { PushMessage } from "#lib/server/push/message.ts";

const apple = vi.hoisted(() => ({ connectedTo: "", origin: "" }));

vi.mock("$app/env/private", async () => {
	const { generateKeyPairSync } = await import("node:crypto");
	const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
	const key = privateKey.export({ type: "pkcs8", format: "der" }).toString("base64");
	return { APPLE_PUSH_KEY: `TEAM123456.KEY1234567.${key}` };
});
vi.mock(import("node:http2"), async (importOriginal) => {
	const original = await importOriginal();
	const connect = ((origin: string) => {
		apple.connectedTo = origin;
		return original.connect(apple.origin);
	}) as typeof original.connect;
	return { ...original, connect };
});

const token = "0a".repeat(32);
const endpoint = `https://api.push.apple.com/3/device/${token}`;
const message: PushMessage = {
	title: "Assigned to you",
	body: "Marloes updated order ORD-1",
	path: "/notifications/7",
	tag: "notification-7",
	locale: "en",
};

const received: { headers: IncomingHttpHeaders; body: string }[] = [];
let answer = { status: 200, body: "" };
let cancels = false;
const server = createServer((request, response) => {
	if (cancels) return response.stream.close(constants.NGHTTP2_CANCEL);
	let body = "";
	request.setEncoding("utf8");
	request.on("data", (part: string) => (body += part));
	request.on("end", () => {
		received.push({ headers: request.headers, body });
		response.writeHead(answer.status).end(answer.body);
	});
});

beforeAll(async () => {
	await new Promise<void>((listening) => server.listen(0, "127.0.0.1", listening));
	apple.origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());
beforeEach(() => {
	received.length = 0;
	cancels = false;
	answer = { status: 200, body: "" };
});

const read = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString()) as object;

test("is addressed to the brand's app and opens its page", async () => {
	expect(await sendToApp(endpoint, message)).toBe("sent");
	expect(apple.connectedTo).toBe("https://api.push.apple.com");
	const [{ headers, body }] = received;
	expect(headers).toMatchObject({
		":method": "POST",
		":path": `/3/device/${token}`,
		"apns-topic": brand.identifier,
		"apns-push-type": "alert",
		"apns-collapse-id": message.tag,
	});
	expect(JSON.parse(body)).toEqual({
		aps: { alert: { title: message.title, body: message.body }, sound: "default" },
		path: message.path,
	});
});

test("is signed with the brand's key, with one token for many messages", async () => {
	await sendToApp(endpoint, message);
	await sendToApp(endpoint, message);
	const [first, second] = received.map(({ headers }) => headers.authorization!);
	expect(second).toBe(first);
	const [head, claims, signature] = first.replace("bearer ", "").split(".");
	expect(read(head)).toEqual({ alg: "ES256", kid: "KEY1234567" });
	expect(read(claims)).toEqual({ iss: "TEAM123456", iat: expect.any(Number) });
	const key = Buffer.from(APPLE_PUSH_KEY!.split(".")[2], "base64");
	const signed = verify(
		"sha256",
		Buffer.from(`${head}.${claims}`),
		{
			key: createPublicKey({
				key: `-----BEGIN PRIVATE KEY-----\n${key.toString("base64")}\n-----END PRIVATE KEY-----`,
			}),
			dsaEncoding: "ieee-p1363",
		},
		Buffer.from(signature, "base64url"),
	);
	expect(signed).toBe(true);
});

test("stays under the 4 KB Apple takes, whatever the text", async () => {
	await sendToApp(endpoint, { ...message, body: "€".repeat(5000) });
	expect(Buffer.byteLength(received[0].body)).toBeLessThan(4096);
});

test.each([
	[410, "Unregistered"],
	[410, "ExpiredToken"],
	[400, "BadDeviceToken"],
])("says the phone is gone at a %i %s", async (status, reason) => {
	answer = { status, body: JSON.stringify({ reason }) };
	expect(await sendToApp(endpoint, message)).toBe("gone");
});

test("throws when Apple cancels, rather than wait for ever", async () => {
	cancels = true;
	await expect(sendToApp(endpoint, message)).rejects.toThrow("Apple's push service");
});

test("throws at any other refusal, with Apple's reason and without the address", async () => {
	answer = { status: 403, body: JSON.stringify({ reason: "InvalidProviderToken" }) };
	const failed = await sendToApp(endpoint, message).catch((error: Error) => error.message);
	expect(failed).toBe("Apple's push service answered 403: InvalidProviderToken");
});
