import { stringify } from "devalue";
import { beforeEach, describe, expect, test, vi } from "vite-plus/test";

import { APP_SCOPE_HEADER } from "#lib/mobile-app.ts";

vi.mock("$app/navigation", () => ({ refreshAll: vi.fn<() => Promise<void>>() }));
vi.mock("$app/env", () => ({ version: "1" }));

/** As much of IndexedDB as `offline.ts` uses: each request answers later, in the order they came. */
function fakeStore() {
	const kept = new Map<string, unknown>();
	const later = (result: () => unknown) => {
		const request = { result: undefined as unknown, onsuccess: () => {} };
		setTimeout(() => {
			request.result = result();
			request.onsuccess();
		});
		return request;
	};
	const store = {
		get: (key: string) => later(() => kept.get(key)),
		put: (value: unknown, key: string) => later(() => kept.set(key, value)),
		delete: (key: string) => later(() => kept.delete(key)),
		clear: () => later(() => kept.clear()),
		getAllKeys: () => later(() => [...kept.keys()]),
	};
	return { open: () => later(() => ({ transaction: () => ({ objectStore: () => store }) })) };
}

const whose = (scope: string) => new Headers({ [APP_SCOPE_HEADER]: scope });
const answer = (value: unknown, more = {}) =>
	JSON.stringify({ type: "result", data: stringify({ _: value, ...more }) });

async function phone() {
	vi.resetModules();
	const local = new Map<string, string>();
	vi.stubGlobal("indexedDB", fakeStore());
	vi.stubGlobal("localStorage", {
		getItem: (key: string) => local.get(key) ?? null,
		setItem: (key: string, value: string) => local.set(key, value),
		removeItem: (key: string) => local.delete(key),
	});
	return import("../../mobile/offline.ts");
}

describe("the answers the mobile app keeps", () => {
	let app: Awaited<ReturnType<typeof phone>>;
	beforeEach(async () => {
		app = await phone();
	});

	test("a page's first answers, which come together, are all kept", async () => {
		const asked = app.askedAt();
		await Promise.all(
			["/a", "/b", "/c"].map((path) => app.keepAnswer(path, answer(path), whose("north"), asked)),
		);
		for (const path of ["/a", "/b", "/c"]) expect(await app.recallAnswer(path)).toBe(answer(path));
	});

	test("another organization's stand in for none of this one's, also one that comes late", async () => {
		const before = app.askedAt();
		await app.keepAnswer("/order/123", answer("north"), whose("north"), before);
		await app.keepAnswer("/work", answer("south"), whose("south"), app.askedAt());
		expect(await app.recallAnswer("/order/123")).toBeNull();

		await app.keepAnswer("/order/123", answer("north"), whose("north"), before);
		expect(await app.recallAnswer("/order/123")).toBeNull();
		expect(await app.recallAnswer("/work")).toBe(answer("south"));
	});

	test("none are left after signing out, and a late one isn't kept", async () => {
		const asked = app.askedAt();
		await app.keepAnswer("/work", answer("north"), whose("north"), asked);
		await app.forgetAnswers();
		await app.keepAnswer("/work", answer("north"), whose("north"), asked);
		expect(await app.recallAnswer("/work")).toBeNull();
	});

	test("one the server refuses since is forgotten, the others stay", async () => {
		for (const path of ["/order/1", "/order/2"]) {
			await app.keepAnswer(path, answer(path), whose("north"), app.askedAt());
		}
		await app.forgetAnswer("/order/1");
		expect(await app.recallAnswer("/order/1")).toBeNull();
		expect(await app.recallAnswer("/order/2")).not.toBeNull();
	});

	test("one in another language isn't shown", async () => {
		await app.keepAnswer("/work", answer("north"), whose("north"), app.askedAt());
		localStorage.setItem("cookies", JSON.stringify({ PARAGLIDE_LOCALE: "nl" }));
		expect(await app.recallAnswer("/work")).toBeNull();
	});

	test("an old one isn't shown", async () => {
		await app.keepAnswer("/work", answer("north"), whose("north"), app.askedAt());
		vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 8 * 24 * 60 * 60 * 1000 });
		expect(await app.recallAnswer("/work")).toBeNull();
		vi.useRealTimers();
	});

	test("an old one is thrown away when the app starts, a newer one stays", async () => {
		await app.keepAnswer("/old", answer(1), whose("north"), app.askedAt());
		vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 8 * 24 * 60 * 60 * 1000 });
		await app.keepAnswer("/new", answer(2), whose("north"), app.askedAt());
		await app.forgetOldAnswers();
		vi.useRealTimers();
		// Back in time, where the old one would still be shown.
		expect(await app.recallAnswer("/old")).toBeNull();
		expect(await app.recallAnswer("/new")).toBe(answer(2));
	});

	test("offers and what the search found aren't kept", async () => {
		for (const name of ["getOpenOffers", "findRecords", "getOrder"]) {
			await app.keepAnswer(
				`/_app/remote/abc/${name}?payload=x`,
				answer(1),
				whose("north"),
				app.askedAt(),
			);
		}
		const recall = (name: string) => app.recallAnswer(`/_app/remote/abc/${name}?payload=x`);
		expect(await recall("getOpenOffers")).toBeNull();
		expect(await recall("findRecords")).toBeNull();
		expect(await recall("getOrder")).not.toBeNull();
	});

	test("a query's answer lists the query itself; a redirect or an error isn't kept", async () => {
		const keep = (path: string, text: string) =>
			app.keepAnswer(path, text, whose("north"), app.askedAt());
		await keep("/own", answer(1, { q: { "id/own/": { v: 1 } } }));
		await keep("/failed", answer(1, { q: { "id/other/": { e: { status: 500 } } } }));
		await keep("/redirect", JSON.stringify({ type: "result", data: stringify({ redirect: "/" }) }));
		await keep("/refused", JSON.stringify({ type: "error", error: { status: 404 } }));
		expect(await app.recallAnswer("/own")).not.toBeNull();
		for (const path of ["/failed", "/redirect", "/refused"]) {
			expect(await app.recallAnswer(path)).toBeNull();
		}
	});

	test("a batch query's is kept by what it asked, till one of those is refused", async () => {
		const path = "/_app/remote/abc/getOrder?payloads=%5B%22x%22%2C%22y%22%5D";
		const keep = (...results: object[]) =>
			app.keepAnswer(path, answer(results), whose("north"), app.askedAt());
		const good = { type: "result", data: { type: "error" } };
		await keep(good, good);
		expect(await app.recallAnswer(path)).not.toBeNull();
		const changed = { "abc/getOrder/y": { v: 2 }, "abc/getOrders/x": { v: 2 } };
		expect(await app.outdatedBy(answer(null, { q: changed }))).toEqual([path]);
		expect(await app.outdatedBy(answer(null, { q: { "abc/getOrder/z": { v: 2 } } }))).toEqual([]);
		await keep(good, { type: "error", error: { status: 404 } });
		expect(await app.recallAnswer(path)).toBeNull();
	});

	test("a change names the kept queries it refreshed", async () => {
		const path = "/_app/remote/abc/getMyOrder?payload=WyJPIl0";
		await app.keepAnswer(path, answer(1), whose("north"), app.askedAt());
		const refreshed = { "abc/getMyOrder/WyJPIl0": { v: 2 }, "abc/getMyWork/": { v: 3 } };
		expect(await app.outdatedBy(answer(null, { q: refreshed }))).toEqual([path]);
	});
});
