/**
 * Who is told what on their phone (`#lib/server/push/`), on the seeded demo database: only what their
 * bell shows them, only in the browsers they turned it on in, and once.
 */
import { beforeAll, beforeEach, describe, expect, test, vi } from "vite-plus/test";

import {
	getPushSettings,
	subscribeToPush,
	unsubscribeFromPush,
} from "#lib/notifications/push.remote.ts";
import { createOrders } from "#lib/orders/server/index.ts";
import { db } from "#lib/server/db/index.ts";
import type { PushAddress } from "#lib/server/push/browser.ts";
import { sendNews } from "#lib/server/push/deliver.ts";
import type { PushMessage } from "#lib/server/push/message.ts";
import { GET } from "#routes/notifications/[id]/+server.ts";
import type { Actor } from "#unit/lib/server/harness/actors.ts";
import {
	as,
	call,
	data,
	north,
	organizationId,
	rows,
	south,
	value,
} from "#unit/lib/server/harness/index.ts";

const { sent, answers } = vi.hoisted(() => ({
	sent: [] as { to: string; message: PushMessage }[],
	answers: new Map<string, "gone" | Error>(),
}));

vi.mock("#lib/server/push/keys.ts", () => ({ pushPublicKey: "key", pushAuthorization: vi.fn() }));
vi.mock(import("#lib/server/push/send.ts"), async (importOriginal) => ({
	...(await importOriginal()),
	sendPush: ({ endpoint }: PushAddress, message: PushMessage) => {
		sent.push({ to: endpoint, message });
		const answer = answers.get(endpoint);
		return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer ?? "sent");
	},
}));

const northId = organizationId("north");
const phone = (name: string) => `https://web.push.apple.com/${name}`;
const keys = { p256dh: "B".repeat(87), auth: "a".repeat(22) };

let customerId: number;
let erikId: number;

/** Turns push on for `actor` in the browser `name`, with a session of theirs. */
async function turnOn(actor: Actor, name: string, locale: "en" | "nl" = "en") {
	const { userId } = await as(actor, () => data(getPushSettings));
	await rows(
		`insert or ignore into session (id, user_id, token, expires_at, updated_at) values (?, ?, ?, ?, ?)`,
		[`harness-${userId}`, userId, `harness-${userId}`, Date.now() + 3_600_000, Date.now()],
	);
	const answer = await as(actor, () => call(subscribeToPush, { endpoint: phone(name), keys }), {
		locale,
	});
	expect(answer).toMatchObject({ status: 200 });
	return `harness-${userId}`;
}

/** Orders for Erik, made by the office. */
const assign = (count = 1, by: Actor = north.owner) =>
	as(by, () =>
		db.transaction((tx) =>
			createOrders(
				tx,
				Array.from({ length: count }, () => ({
					customerId,
					type: "repair" as const,
					description: "Push test",
					engineerId: erikId,
				})),
			),
		),
	);

const news = () => as(north.owner, () => sendNews(northId));
const subscribed = () =>
	rows<{ endpoint: string }>("select endpoint from push_subscription order by endpoint").then(
		(found) => found.map((each) => each.endpoint),
	);

beforeAll(async () => {
	customerId = await value("select id from customer where organization_id = ? limit 1", [northId]);
	erikId = await value(
		"select e.id from engineer e join user u on u.id = e.user_id where u.email = ? and e.organization_id = ?",
		[north.engineer.email, northId],
	);
});

beforeEach(async () => {
	await rows("delete from push_subscription");
	sent.length = 0;
	answers.clear();
});

describe("what a phone is told", () => {
	test("the engineer's new order, once, in the phone's language, not who made it", async () => {
		await turnOn(north.engineer, "erik", "nl");
		await turnOn(north.owner, "owner");
		const [order] = await assign();
		await news();
		await news();
		expect(sent).toEqual([
			{
				to: phone("erik"),
				message: expect.objectContaining({
					title: "Aan jou toegewezen",
					body: expect.stringContaining(`opdracht ${order.number}`),
					locale: "nl",
				}),
			},
		]);
	});

	test("nothing of before it was turned on, and nothing seen in the bell", async () => {
		await assign();
		await turnOn(north.engineer, "erik");
		await news();
		expect(sent).toEqual([]);

		await assign();
		await rows(
			`insert or replace into notification_seen (organization_id, user_id, last_seen_activity_id)
			 select organization_id, user_id, (select max(id) from activity where organization_id = ?)
			 from push_subscription`,
			[northId],
		);
		await news();
		expect(sent).toEqual([]);
	});

	test("many at once as a number", async () => {
		await turnOn(north.engineer, "erik");
		await assign(5);
		await news();
		expect(sent.map(({ message }) => message.body)).toEqual(["5 new notifications"]);
	});

	test("nothing of another organization's", async () => {
		await turnOn(south.owner, "south");
		await assign();
		await news();
		await as(south.owner, () => sendNews(organizationId("south")));
		expect(sent).toEqual([]);
	});

	test("nothing once they're no longer a member", async () => {
		await turnOn(north.engineer, "erik");
		await assign();
		const member = await rows<{ id: string; role: string; user_id: string }>(
			"select m.* from member m join push_subscription p on p.user_id = m.user_id and p.organization_id = m.organization_id",
		);
		await rows("update member set organization_id = ? where id = ?", [
			organizationId("south"),
			member[0].id,
		]);
		await news();
		await rows("update member set organization_id = ? where id = ?", [northId, member[0].id]);
		expect(sent).toEqual([]);
	});
});

describe("which phones", () => {
	test("one whose push service no longer knows it is forgotten, another's failure isn't", async () => {
		await turnOn(north.engineer, "erik");
		await turnOn(north.engineer, "erik-old");
		await turnOn(north.engineer, "erik-busy");
		await turnOn(north.engineer, "erik-new");
		await rows("update push_subscription set created_at = created_at - 120 where endpoint = ?", [
			phone("erik-old"),
		]);
		answers.set(phone("erik-old"), "gone");
		// Its push service may just not know it yet.
		answers.set(phone("erik-new"), "gone");
		answers.set(phone("erik-busy"), new Error("503"));
		const logged = vi.spyOn(console, "error").mockImplementation(() => {});
		await assign();
		await news();
		expect(sent).toHaveLength(4);
		expect(logged).toHaveBeenCalledOnce();
		logged.mockRestore();
		expect(await subscribed()).toEqual([phone("erik"), phone("erik-busy"), phone("erik-new")]);
	});

	test("one ends with the session it was turned on in", async () => {
		const session = await turnOn(north.engineer, "erik");
		await rows("delete from session where id = ?", [session]);
		expect(await subscribed()).toEqual([]);
	});

	test("one whose session ran out is told nothing", async () => {
		const session = await turnOn(north.engineer, "erik");
		await rows("update session set expires_at = ? where id = ?", [Date.now() - 1000, session]);
		await assign();
		await news();
		await rows("delete from session where id = ?", [session]);
		expect(sent).toEqual([]);
	});

	test("one is whoever's turned it on last, and only they turn it off", async () => {
		await turnOn(north.engineer, "shared");
		await turnOn(south.owner, "shared");
		expect(await value("select count(*) from push_subscription")).toBe(1);
		await as(north.engineer, () => call(unsubscribeFromPush, phone("shared")));
		expect(await subscribed()).toEqual([phone("shared")]);
		await as(south.owner, () => call(unsubscribeFromPush, phone("shared")));
		expect(await subscribed()).toEqual([]);
	});

	test("turning it on again loses no news in between", async () => {
		await turnOn(north.engineer, "erik");
		await assign();
		await turnOn(north.engineer, "erik");
		await news();
		expect(sent).toHaveLength(1);
	});

	test("only a push service's address", async () => {
		const endpoint = "https://internal.example.com/";
		const answer = await as(north.owner, () => call(subscribeToPush, { endpoint, keys }));
		expect(answer).toMatchObject({ status: 400 });
	});

	test("the iPhone app's, which has no keys, is told the same as a browser", async () => {
		await turnOn(north.engineer, "erik");
		const app = `https://api.push.apple.com/3/device/${"0a".repeat(32)}`;
		const turnOnApp = (keysToo?: typeof keys) =>
			as(north.engineer, () => call(subscribeToPush, { endpoint: app, keys: keysToo }));
		expect(await turnOnApp(keys)).toMatchObject({ status: 400 });
		expect(await turnOnApp()).toMatchObject({ status: 200 });
		const withoutKeys = await as(north.engineer, () =>
			call(subscribeToPush, { endpoint: phone("erik") }),
		);
		expect(withoutKeys).toMatchObject({ status: 400 });

		await assign();
		await news();
		expect(sent.map(({ to }) => to).toSorted()).toEqual([app, phone("erik")]);
		expect(sent[0].message).toEqual(sent[1].message);
	});
});

describe("where a message leads", () => {
	const opened = (actor: Actor, id: string, headers: Record<string, string> = {}) =>
		as(actor, async () => {
			const get = GET as (event: object) => Promise<Response>;
			const request = new Request("http://localhost/", { headers });
			return await get({ params: { id }, url: new URL(request.url), request }).catch(
				(thrown: { location: string }) => thrown.location,
			);
		});

	test("to the order in the shell of who opens it, else home", async () => {
		const [order] = await assign();
		const id = String(
			await value("select max(id) from activity where subject_label = ?", [order.number]),
		);
		expect(await opened(north.engineer, id)).toBe(`/my/${order.number}`);
		expect(await opened(north.owner, id)).toBe(`/orders/${order.number}`);
		// The app opens an order on the planner's pages.
		expect(await opened(north.owner, id, { "x-app-api": "2" })).toBe(`/planner/${order.number}`);
		expect(await opened(south.owner, id)).toBe("/");
		expect(await opened(north.owner, "nonsense")).toBe("/");
		await rows('update "order" set engineer_id = null where number = ?', [order.number]);
		expect(await opened(north.engineer, id)).toBe("/my");
	});
});
