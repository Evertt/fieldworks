/**
 * What the service worker makes of the server's answers: which it keeps, and which say that what it
 * kept before is no longer the user's. In the shapes SvelteKit sends (devalue's text for the data).
 * That it then forgets the kept answer is `service-worker.test.ts`'s (e2e).
 */
import { stringify } from "devalue";
import { describe, expect, test } from "vite-plus/test";

import { batchUrl } from "#lib/batch-query.ts";

import { goneWith, refuses, storable } from "../../../service-worker/answers.ts";

const query = new URL("https://app.example/_app/remote/abc/getAutomationSettings");
const batch = new URL(batchUrl("https://app.example/_app/remote/abc/getOrder", ["a", "b"]));
const page = new URL("https://app.example/energy/__data.json");

const result = (data: unknown) => JSON.stringify({ type: "result", data: stringify(data) });
const failed = (status: number) =>
	JSON.stringify({ type: "error", error: { status, message: "No" } });
const found = { type: "result", data: { number: "WO-1", error: "E12 on the display" } };
const missing = (status: number) => ({ type: "error", error: { status, message: "No" } });
const nodes = (...of: unknown[]) => JSON.stringify({ type: "data", nodes: of });

describe("an answer the server gives", () => {
	test.each([
		["a query's", query, result({ _: { rules: [] } })],
		["a batch query's", batch, result({ _: [{ type: "result", data: { number: "WO-1" } }] })],
		["a page's data", page, nodes({ type: "data", data: [] }, null)],
	])("%s is kept, and refuses nothing", (_, url, body) => {
		expect(storable(url, body)).toBe(true);
		expect(refuses(url, 200, body)).toBe(false);
	});

	test("a record that has a field called error refuses nothing", () => {
		expect(refuses(batch, 200, result({ _: [found] }))).toBe(false);
	});
});

describe("a refusal", () => {
	test.each([401, 403, 404])("a %i, however it's said, isn't kept and ends what was", (status) => {
		for (const [url, body] of [
			[query, failed(status)],
			[batch, failed(status)],
			[batch, result({ _: [found, missing(status)] })],
			[page, nodes(null, { type: "error", error: { status, message: "No" }, status })],
		] as const) {
			expect(storable(url, body), body).toBe(false);
			expect(refuses(url, 200, body), body).toBe(true);
		}
		expect(refuses(query, status, "")).toBe(true);
	});

	test("so does one that sends the user elsewhere", () => {
		const elsewhere = result({ redirect: "/my" });
		expect(storable(query, elsewhere)).toBe(false);
		expect(refuses(query, 200, elsewhere)).toBe(true);
		const away = JSON.stringify({ type: "redirect", location: "/login" });
		expect(storable(page, away)).toBe(false);
		expect(refuses(page, 200, away)).toBe(true);
	});
});

describe("what goes with a refusal", () => {
	const of = (...payloads: string[]) =>
		batchUrl("https://app.example/_app/remote/abc/getOrder", payloads);
	const gone = (url: URL, body: string, kept: string) => goneWith(url, body)(kept);

	test("every kept batch with the refused record, not those of the others asked with it", () => {
		const body = result({ _: [missing(404), found] });
		expect(gone(batch, body, of("a", "b"))).toBe(true);
		expect(gone(batch, body, of("a"))).toBe(true);
		expect(gone(batch, body, of("c", "a"))).toBe(true);
		expect(gone(batch, body, of("b"))).toBe(false);
		expect(gone(batch, body, of("a").replace("getOrder", "getOther"))).toBe(false);
	});

	test("all it asked for, when the whole batch is refused", () => {
		expect(gone(batch, failed(403), of("b"))).toBe(true);
		expect(gone(batch, failed(403), of("c"))).toBe(false);
	});

	test("only itself, for any other query", () => {
		expect(gone(query, failed(403), query.href)).toBe(true);
		expect(gone(query, failed(403), `${query.href}?payload=x`)).toBe(false);
	});
});

test("a server that fails says nothing about what was kept", () => {
	for (const [url, status, body] of [
		[query, 200, failed(500)],
		[query, 502, "<html>Bad gateway</html>"],
		[batch, 200, result({ _: [found, missing(500)] })],
		[page, 200, nodes({ type: "error", error: { status: 500, message: "No" } })],
	] as const) {
		expect(storable(url, body), body).toBe(false);
		expect(refuses(url, status, body), body).toBe(false);
	}
});
