/** A push message on its way: encrypted as RFC 8291 has it, signed as RFC 8292, to push services only. */
import { afterEach, describe, expect, test, vi } from "vite-plus/test";

import { fromBase64Url, toBase64Url } from "#lib/server/push/base64url.ts";
import { encryptPush } from "#lib/server/push/encrypt.ts";
import type { PushMessage } from "#lib/server/push/message.ts";
import { isPushEndpoint, sendPush } from "#lib/server/push/send.ts";

// The server's keys of RFC 8292's example would do; these are RFC 8291's application server's.
const publicKey =
	"BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
const privateKey = "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw";

vi.mock("$app/env/private", () => ({
	APPLE_PUSH_KEY: undefined,
	ORIGIN: "https://app.example.com",
	PUSH_KEYS:
		"BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8.yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
}));

const keys = {
	p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
	auth: "BTBZMqHH6r4Tts7J_aSIgg",
};
const address = { endpoint: "https://web.push.apple.com/abc", ...keys };
const message: PushMessage = {
	title: "Assigned to you",
	body: "Marloes updated order ORD-1",
	path: "/notifications/7",
	tag: "notification-7",
	locale: "en",
};

const point = fromBase64Url(publicKey);
const jwk = {
	kty: "EC",
	crv: "P-256",
	x: toBase64Url(point.slice(1, 33)),
	y: toBase64Url(point.slice(33)),
};

afterEach(() => vi.unstubAllGlobals());

test("encrypts as the example of RFC 8291 does", async () => {
	const curve = { name: "ECDH", namedCurve: "P-256" };
	const pair = {
		publicKey: await crypto.subtle.importKey("jwk", jwk, curve, true, []),
		privateKey: await crypto.subtle.importKey("jwk", { ...jwk, d: privateKey }, curve, true, [
			"deriveBits",
		]),
	};
	const body = await encryptPush("When I grow up, I want to be a watermelon", keys, {
		pair,
		salt: fromBase64Url("DGv6ra1nlYgDCS1FRnbzlw"),
	});
	expect(toBase64Url(body)).toBe(
		"DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
	);
});

describe("sendPush()", () => {
	const answer = (status: number) => {
		const post = vi.fn((_url: string, _init: RequestInit) =>
			Promise.resolve(new Response(status === 201 ? null : "why", { status })),
		);
		vi.stubGlobal("fetch", post);
		return post;
	};

	test("posts it signed for the push service it goes to", async () => {
		const post = answer(201);
		expect(await sendPush(address, message)).toBe("sent");
		const [url, init] = post.mock.calls[0];
		expect(url).toBe(address.endpoint);
		const headers = new Headers(init.headers);
		expect(headers.get("content-encoding")).toBe("aes128gcm");
		expect(Number(headers.get("ttl"))).toBeGreaterThan(0);

		const [, token, key] = /^vapid t=(.+), k=(.+)$/.exec(headers.get("authorization")!)!;
		expect(key).toBe(publicKey);
		const [head, claims, signature] = token.split(".");
		const signed = await crypto.subtle.verify(
			{ name: "ECDSA", hash: "SHA-256" },
			await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, [
				"verify",
			]),
			fromBase64Url(signature),
			new TextEncoder().encode(`${head}.${claims}`),
		);
		expect(signed).toBe(true);
		const read = JSON.parse(new TextDecoder().decode(fromBase64Url(claims)));
		expect(read).toMatchObject({
			aud: "https://web.push.apple.com",
			sub: "https://app.example.com/",
		});
		// Apple refuses one that is valid for over a day.
		expect(read.exp - Date.now() / 1000).toBeLessThan(24 * 60 * 60);
	});

	test("stays under the 4 KB a push service takes, whatever the text", async () => {
		const post = answer(201);
		await sendPush(address, { ...message, body: "€".repeat(5000) });
		expect((post.mock.calls[0][1].body as Uint8Array).length).toBeLessThan(4096);
	});

	test.each([404, 410])("says the subscription is gone at a %i", async (status) => {
		answer(status);
		expect(await sendPush(address, message)).toBe("gone");
	});

	test("throws at any other refusal, without the address", async () => {
		answer(403);
		const failed = await sendPush(address, message).catch((error: Error) => error.message);
		expect(failed).toBe("The push service answered 403: why");
	});

	test("posts to nothing but a push service", async () => {
		const post = answer(201);
		await sendPush({ ...address, endpoint: "https://internal.example.com/" }, message);
		expect(post).not.toHaveBeenCalled();
	});
});

test.each([
	["https://web.push.apple.com/QGk", true],
	["https://fcm.googleapis.com/fcm/send/abc", true],
	["https://updates.push.services.mozilla.com/wpush/v2/abc", true],
	["https://wns2-db5p.notify.windows.com/w/?token=abc", true],
	["http://web.push.apple.com/QGk", false],
	["https://web.push.apple.com:8443/QGk", false],
	["https://user@web.push.apple.com/QGk", false],
	["https://web.push.apple.com.example.com/", false],
	["https://evilpush.apple.com.example.com/", false],
	["https://localhost/", false],
	[`https://api.push.apple.com/3/device/${"0a".repeat(32)}`, true],
	[`https://api.sandbox.push.apple.com/3/device/${"0a".repeat(32)}`, true],
	["https://api.push.apple.com/3/device/", false],
	[`https://api.push.apple.com/3/device/${"0a".repeat(32)}/../..`, false],
	["https://api.push.apple.com/anything", false],
	["not an address", false],
])("%s is a push service's address: %s", (endpoint, is) => {
	expect(isPushEndpoint(endpoint)).toBe(is);
});
