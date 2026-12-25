import { expect, test } from "vite-plus/test";

import { batchPayloads, batchUrl, mayBeBatch, payloadsIn, requestOf } from "#lib/batch-query.ts";

const path = "/_app/remote/abc/getOrder";
const json = { "content-type": "application/json" };

test("a batch query's URL names what it asks for, and leads back to its request", () => {
	const url = batchUrl(path, ["WyJPIl0", "a&b=c"]);
	expect(batchPayloads(url)).toEqual(["WyJPIl0", "a&b=c"]);
	const [to, init] = requestOf(url);
	expect(to).toBe(path);
	expect(mayBeBatch(init.method!, to, new Headers(init.headers))).toBe(true);
	expect(payloadsIn(init.body as string)).toEqual(["WyJPIl0", "a&b=c"]);
});

test("another query's URL is its own request", () => {
	expect(batchPayloads(`${path}?payload=x`)).toBeUndefined();
	expect(requestOf(`${path}?payload=x`)).toEqual([`${path}?payload=x`, {}]);
});

test("a command or a form isn't a batch query", () => {
	expect(mayBeBatch("POST", path, new Headers({ ...json, "x-sveltekit-pathname": "/" }))).toBe(
		false,
	);
	expect(mayBeBatch("POST", "/login", new Headers(json))).toBe(false);
	expect(mayBeBatch("GET", path, new Headers(json))).toBe(false);
	expect(payloadsIn('{"payload":"x"}')).toBeUndefined();
	expect(payloadsIn('{"payloads":[1]}')).toBeUndefined();
	expect(payloadsIn("no json")).toBeUndefined();
});
