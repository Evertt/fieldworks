/**
 * A live query's answers (`live()`): when its records last changed, or what its `answer` makes of
 * each change, from its first answer until its request ends. As a tenant's request, made up: the
 * request event is a stand-in, the change bus the real one.
 */
import { AsyncLocalStorage } from "node:async_hooks";

import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

import { ACCESS_REVOKED, type FeedAnswer, type TenantChange } from "#lib/activity/index.ts";
import { ChangeFeed } from "#lib/components/activity/change-feed.ts";
import { announceChange, type Change, streamOf } from "#lib/server/changes.ts";
import type { DurableRequest } from "#lib/server/db/durable.ts";
import { FEED_WINDOW, live, liveFeed, readAt } from "#lib/server/live.ts";

const event = vi.hoisted(() => ({
	locals: {} as Record<string, unknown>,
	request: { signal: new AbortController().signal },
}));
vi.mock("$app/server", () => ({ getRequestEvent: () => event }));
// `feedFor()` (specs on the seeded database: `portal.spec.ts`, `activity.spec.ts`) asks the
// registry, which pulls in the modules' remote functions; the stream is what's under test here.
vi.mock("#lib/server/access/index.ts", () => ({ readable: vi.fn(), visible: vi.fn() }));
vi.mock("#lib/server/access/viewer.ts", () => ({ viewer: vi.fn() }));

let request: AbortController;
/** Starts a request of the tenant `organizationId`'s (each test its own, so their changes don't meet). */
function signIn(organizationId: string) {
	request = new AbortController();
	event.request.signal = request.signal;
	event.locals = {
		user: { id: "u1", name: "Avery" },
		tenant: { organizationId, roles: ["owner"], modules: [] },
	};
}

/** Lets pending promise callbacks run. */
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
/** The next answer, or "waiting" if there's none yet (the same `pending` one, if given). */
const nextOf = <T>(answers: AsyncGenerator<T, void>, pending = answers.next()) =>
	Promise.race([pending, tick().then(() => "waiting" as const)]);

afterEach(() => {
	request.abort();
	vi.useRealTimers();
	globalThis.durableRequests = undefined;
});

describe("live(types)", () => {
	beforeEach(() => signIn("org-types"));

	test("answers when its types last changed, then again on each change", async () => {
		announceChange("org-types", "order");
		const answers = live(["order", "customer"]);
		const first = await answers.next();
		expect(first.value).toBeGreaterThan(0);
		const pending = answers.next();
		expect(await nextOf(answers, pending)).toBe("waiting");

		await new Promise((resolve) => setTimeout(resolve, 2));
		announceChange("org-types", "customer");
		expect((await pending).value).toBeGreaterThan(first.value as number);
	});

	test("answers 0 for types that haven't changed since the server started", async () => {
		expect((await live(["engineer"]).next()).value).toBe(0);
	});

	test("ignores changes of other types and other tenants", async () => {
		const answers = live(["equipment"]);
		await answers.next();
		announceChange("org-types", "order");
		announceChange("org-elsewhere", "equipment");
		expect(await nextOf(answers)).toBe("waiting");
	});

	test("doesn't miss a change between the call and its first answer", async () => {
		const answers = live(["site"]);
		announceChange("org-types", "site");
		await answers.next();
		expect(await nextOf(answers)).toMatchObject({ done: false });
	});

	test("answers once for a burst of changes", async () => {
		const answers = live(["location"]);
		await answers.next();
		announceChange("org-types", "location");
		announceChange("org-types", "location");
		announceChange("org-types", "location");
		await answers.next();
		expect(await nextOf(answers)).toBe("waiting");
	});
});

describe("live(record)", () => {
	beforeEach(() => signIn("org-record"));

	test("answers when the record last changed, then again on each change but its deletion", async () => {
		vi.useFakeTimers({ now: 1_000_000 });
		expect((await live({ type: "order", id: 3 }).next()).value).toBe(0);
		announceChange("org-record", "order", { id: "3", action: "updated" });
		announceChange("org-record", "order", { id: "4", action: "updated" });
		const answers = live({ type: "order", id: 3 });
		expect((await answers.next()).value).toBe(1_000_000);

		vi.setSystemTime(1_000_010);
		announceChange("org-record", "order", { id: "3", action: "deleted" });
		expect((await answers.next()).value).toBe(1_000_000);
		vi.setSystemTime(1_000_020);
		announceChange("org-record", "order", { id: "3", action: "updated" });
		expect((await answers.next()).value).toBe(1_000_020);
	});
});

describe("live(watched, answer)", () => {
	beforeEach(() => signIn("org-answer"));

	test("answers with what `answer` makes of nothing first, then of each change", async () => {
		const answers = live(["order"], (change) => change?.action ?? "first");
		expect((await answers.next()).value).toBe("first");
		announceChange("org-answer", "order", { action: "updated" });
		expect((await answers.next()).value).toBe("updated");
	});

	test("watches one record: its changes only, with who made them", async () => {
		const answers = live({ type: "customer", id: 7 }, (change) => change?.user?.name ?? null);
		expect((await answers.next()).value).toBeNull();
		const pending = answers.next();
		announceChange("org-answer", "customer", { id: "8", user: { id: "u2", name: "Bo" } });
		expect(await nextOf(answers, pending)).toBe("waiting");
		announceChange("org-answer", "customer", { id: "7", user: { id: "u2", name: "Bo" } });
		expect((await pending).value).toBe("Bo");
	});

	test("ends with the error its answer throws", async () => {
		const answers = live(["order"], () => {
			throw new Error("Not found");
		});
		await expect(answers.next()).rejects.toThrow("Not found");
		expect(await answers.next()).toEqual({ value: undefined, done: true });
	});

	test("answers changes inside the Cloudflare request it was made in", async () => {
		const requests = new AsyncLocalStorage<DurableRequest>();
		globalThis.durableRequests = requests;
		const durable = { storage: {} } as DurableRequest;
		const answers = requests.run(durable, () => live(["order"], () => requests.getStore()));
		// The first runs where it's asked for: here outside the stubbed request (on Cloudflare, in it).
		expect((await answers.next()).value).toBeUndefined();
		announceChange("org-answer", "order");
		expect((await answers.next()).value).toBe(durable);
	});
});

describe("liveFeed(types, present)", () => {
	beforeEach(() => signIn("org-feed"));

	/** A change as the specs present it: its record and what was done. */
	const shown = (change: Change) => ({
		type: change.type,
		id: change.id ?? null,
		at: change.at,
		action: change.action,
		stream: streamOf(change),
	});
	const all = (changes: Change[]) => changes.map(shown);
	/** An answer's records, as `type/id`. */
	const records = (answer: IteratorResult<FeedAnswer<ReturnType<typeof shown>>, void>) =>
		answer.done ? undefined : answer.value.changes.map((change) => `${change.type}/${change.id}`);

	test("answers no changes at first, then each burst's of its types, as `present` makes them", async () => {
		vi.useFakeTimers({ now: 3_000_000, toFake: ["Date"] });
		announceChange("org-feed", "order", { id: "1" });
		const answers = liveFeed(["order"], all);
		expect((await answers.next()).value).toEqual({
			organizationId: "org-feed",
			access: JSON.stringify([["owner"], []]),
			since: 3_000_000,
			now: 3_000_000,
			changes: [],
		});

		vi.setSystemTime(3_000_010);
		const pending = answers.next();
		announceChange("org-feed", "order", { id: "2" });
		announceChange("org-feed", "energy_reading");
		announceChange("org-elsewhere", "order", { id: "3" });
		const answer = await pending;
		expect(answer.value).toMatchObject({ since: 3_000_000, now: 3_000_010 });
		expect(records(answer)).toEqual(["order/2"]);
	});

	test("repeats the changes of its window, the latest of each record, then lets them go", async () => {
		vi.useFakeTimers({ now: 4_000_000, toFake: ["Date"] });
		const answers = liveFeed(["order", "customer", "engineer"], all);
		await answers.next();
		announceChange("org-feed", "order", { id: "1", action: "updated" });
		expect(records(await answers.next())).toEqual(["order/1"]);

		vi.setSystemTime(4_000_000 + FEED_WINDOW - 1);
		announceChange("org-feed", "customer", { id: "1", action: "updated" });
		announceChange("org-feed", "order", { id: "1", action: "scheduled" });
		const both = await answers.next();
		expect(records(both)).toEqual(["customer/1", "order/1"]);
		expect(both.value?.changes[1]).toMatchObject({ action: "scheduled" });

		vi.setSystemTime(4_000_000 + 2 * FEED_WINDOW);
		announceChange("org-feed", "engineer", { id: "1", action: "updated" });
		expect(records(await answers.next())).toEqual(["engineer/1"]);
	});

	test("a message doesn't push an update to the same record out of the window, nor the reverse", async () => {
		const answers = liveFeed(["order"], all);
		await answers.next();
		for (const action of ["updated", "office_message"]) {
			announceChange("org-feed", "order", { id: "1", action });
			await answers.next();
		}
		announceChange("org-feed", "order", { id: "1", action: "scheduled" });
		const { value } = await answers.next();
		expect(value?.changes.map(({ action }) => action)).toEqual(["office_message", "scheduled"]);
	});

	describe("a change made while the one before is presented", () => {
		/** What a tab hears of `first`, and of `second` made while `first` is being presented. */
		async function heardOf(first: Partial<Change>, second: Partial<Change>) {
			// The clock stands still: all of it happens in one millisecond.
			vi.useFakeTimers({ now: Date.now(), toFake: ["Date"] });
			let release = () => {};
			const held = new Promise<void>((resolve) => (release = resolve));
			const answers = liveFeed(["order", "quotation"], async (changes) => {
				await held;
				return changes.map((change): TenantChange => ({
					...shown(change),
					action: change.revokedFrom ? ACCESS_REVOKED : change.action!,
					name: "",
					mine: false,
				}));
			});
			const tab = new ChangeFeed(() => Promise.resolve(0));
			const heard = { order: [] as string[], thread: [] as string[], all: [] as string[] };
			const order = { type: "order", id: "1" } as const;
			tab.subscribe(order, (change) => heard.order.push(change!.action));
			tab.subscribe({ ...order, stream: "thread" }, (change) => heard.thread.push(change!.action));
			tab.subscribeAll((change) => heard.all.push(`${change!.type} ${change!.action}`));
			const receive = async (pending = answers.next()) => {
				const { value } = await pending;
				if (value) tab.receive(value);
			};
			const announce = ({ type = "order", ...details }: Partial<Change>) =>
				announceChange("org-feed", type, { id: "1", ...details });

			await receive();
			const pending = answers.next();
			announce(first);
			await tick();
			announce(second);
			release();
			await receive(pending);
			await receive();
			return heard;
		}

		test("reaches the tab: a message after an update, and an update after a message", async () => {
			expect(await heardOf({ action: "updated" }, { action: "office_message" })).toEqual({
				order: ["updated", "office_message"],
				thread: ["office_message"],
				all: ["order updated", "order office_message"],
			});
			expect((await heardOf({ action: "office_message" }, { action: "updated" })).order).toEqual([
				"office_message",
				"updated",
			]);
		});

		test("reaches it after a module's record's change", async () => {
			const heard = await heardOf({ type: "quotation", action: "sent" }, { action: "updated" });
			expect(heard.order).toEqual(["updated"]);
			expect(heard.all).toEqual(["quotation sent", "order updated"]);
		});

		test("reaches it when it takes the order off the engineer", async () => {
			const heard = await heardOf(
				{ action: "office_message" },
				{ action: "updated", revokedFrom: [{ audience: "engineer", id: 3 }] },
			);
			expect(heard.order).toEqual(["office_message", ACCESS_REVOKED]);
			expect(heard.thread).toEqual(["office_message", ACCESS_REVOKED]);
		});
	});

	test("a change between the call and its first answer is later than that answer", async () => {
		vi.useFakeTimers({ now: Date.now(), toFake: ["Date"] });
		const answers = liveFeed(["order"], all);
		announceChange("org-feed", "order", { id: "1" });
		const first = (await answers.next()).value!;
		expect(first.now).toBe(first.since);
		const { now, changes } = (await answers.next()).value!;
		expect(changes[0].at).toBeGreaterThan(first.now);
		expect(now).toBe(changes[0].at);
	});

	test("answers nothing for a burst `present` leaves nothing of", async () => {
		const answers = liveFeed(["order"], (changes) =>
			all(changes.filter((change) => change.id === "mine")),
		);
		await answers.next();
		const pending = answers.next();
		announceChange("org-feed", "order", { id: "theirs" });
		expect(await nextOf(answers, pending)).toBe("waiting");
		announceChange("org-feed", "order", { id: "mine" });
		expect(records(await pending)).toEqual(["order/mine"]);
	});

	test("stops when its request ends", async () => {
		const answers = liveFeed(["order"], all);
		await answers.next();
		const waiting = answers.next();
		request.abort();
		expect(await waiting).toEqual({ value: undefined, done: true });
	});
});

describe("when its request ends", () => {
	beforeEach(() => signIn("org-end"));

	test("stops answering, also while waiting for a change", async () => {
		const answers = live(["order"]);
		await answers.next();
		const waiting = answers.next();
		request.abort();
		expect(await waiting).toEqual({ value: undefined, done: true });
	});

	test("stops watching though nothing ever asked for an answer (server-side rendering)", async () => {
		const answers = live(["order"]);
		request.abort();
		announceChange("org-end", "order");
		await answers.next();
		expect(await nextOf(answers)).toEqual({ value: undefined, done: true });
	});
});

test("readAt is a millisecond before now, so a change in the same millisecond counts", () => {
	vi.useFakeTimers({ now: 1_000_000 });
	expect(readAt()).toBe(999_999);
});
