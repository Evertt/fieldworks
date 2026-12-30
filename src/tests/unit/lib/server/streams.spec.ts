/**
 * A live query's stream ends with the permission it was opened with: the gate runs once, when it
 * opens, so what changes who may hear what ends the stream, and the browser asks again. Here
 * the hook that keeps the streams (`handleStreams`), on a stream made up, and the changes that end
 * them on the seeded database; a removed member's own tab is `members.test.ts`'s (e2e).
 */
import type { RequestEvent } from "@sveltejs/kit";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";

import { deleteEngineer } from "#lib/engineers/engineers.remote.ts";
import { linkEngineerAccount } from "#lib/engineers/form/account.remote.ts";
import { endStreams, handleStreams, STREAM_LIFE } from "#lib/server/streams.ts";
import { setModules } from "#routes/(app)/settings/settings.remote.ts";
import { as, north, organizationId, submit, value } from "#unit/lib/server/harness/index.ts";

/** Who a stream is of. */
interface Whose {
	userId?: string;
	organizationId?: string;
}

/**
 * Opens a stream of `whose` through the hook, as a live query's answer: `send` puts an event in it,
 * `next` reads what the browser gets. The first answer has come, as a live query gives one at once;
 * not with `during`, which runs while the request is on its way.
 */
async function openStream({ userId, organizationId: id }: Whose, during?: () => void) {
	let source!: ReadableStreamDefaultController<Uint8Array>;
	const cancelled = vi.fn();
	const body = new ReadableStream<Uint8Array>({
		start: (controller) => void (source = controller),
		cancel: cancelled,
	});
	const gone = new AbortController();
	const event = {
		locals: { user: userId && { id: userId }, tenant: id && { organizationId: id } },
		request: new Request("https://app.example/_app/remote/x/watch", { signal: gone.signal }),
	} as unknown as RequestEvent;
	const response = await handleStreams({
		event,
		resolve: async () => {
			during?.();
			return new Response(body, { headers: { "content-type": "text/event-stream" } });
		},
	});
	const reader = response.body!.getReader();
	const stream = {
		response,
		cancelled,
		leave: () => gone.abort(),
		send: (text: string) => source.enqueue(new TextEncoder().encode(text)),
		close: () => source.close(),
		next: async () => {
			const { done, value: chunk } = await reader.read();
			return done ? "closed" : new TextDecoder().decode(chunk);
		},
	};
	if (!during) {
		stream.send("first");
		await stream.next();
	}
	return stream;
}

/**
 * That `event` and what follows make SvelteKit's client ask again: an event it can't read, which it
 * takes for a broken connection. One that only closes is finished to it, and never asked for again.
 */
async function expectEnded(event: string, stream: Awaited<ReturnType<typeof openStream>>) {
	expect(event).toMatch(/^data: .+\n\n$/);
	expect(() => JSON.parse(event.slice("data: ".length))).toThrow(SyntaxError);
	expect(await stream.next()).toBe("closed");
}

/** Whether the stream still brings what's sent. */
async function isOpen(stream: Awaited<ReturnType<typeof openStream>>) {
	try {
		stream.send("still here");
		return (await stream.next()) === "still here";
	} catch {
		return false;
	}
}

afterEach(() => void vi.useRealTimers());

describe("a stream", () => {
	test("passes on what the live query answers, and its end", async () => {
		const stream = await openStream({ userId: "u", organizationId: "o" });
		expect(stream.response.headers.get("content-type")).toBe("text/event-stream");
		stream.send("data: 1");
		expect(await stream.next()).toBe("data: 1");
		stream.close();
		expect(await stream.next()).toBe("closed");
	});

	test("ends when its user's access ends, without the answer already in it", async () => {
		const stream = await openStream({ userId: "u", organizationId: "o" });
		stream.send("data: from after they were removed");
		endStreams({ organizationId: "o", userId: "u" });
		await expectEnded(await stream.next(), stream);
		expect(stream.cancelled).toHaveBeenCalledOnce();
	});

	test("ends while the browser waits for the next answer", async () => {
		const stream = await openStream({ userId: "u", organizationId: "o" });
		const waiting = stream.next();
		endStreams({ organizationId: "o", userId: "u" });
		await expectEnded(await waiting, stream);
	});

	test("goes on for others: another user, and the same one elsewhere", async () => {
		const colleague = await openStream({ userId: "other", organizationId: "o" });
		const elsewhere = await openStream({ userId: "u", organizationId: "p" });
		endStreams({ organizationId: "o", userId: "u" });
		expect(await isOpen(colleague)).toBe(true);
		expect(await isOpen(elsewhere)).toBe(true);
	});

	test("ends for everyone in an organization, and for a user everywhere", async () => {
		const one = await openStream({ userId: "u", organizationId: "o" });
		const two = await openStream({ userId: "other", organizationId: "o" });
		const three = await openStream({ userId: "u", organizationId: "p" });
		endStreams({ organizationId: "o" });
		expect([await isOpen(one), await isOpen(two), await isOpen(three)]).toEqual([
			false,
			false,
			true,
		]);
		endStreams({ userId: "u" });
		expect(await isOpen(three)).toBe(false);
	});

	test("opened while an access changed is asked for again: it may have been let in before", async () => {
		const stream = await openStream({ userId: "u", organizationId: "o" }, () =>
			endStreams({ organizationId: "o", userId: "u" }),
		);
		// After its first answer: a client that never got one doesn't ask again.
		stream.send("first");
		expect(await stream.next()).toBe("first");
		await expectEnded(await stream.next(), stream);
		expect(stream.cancelled).toHaveBeenCalledOnce();
	});

	test("lives no longer than its time, whatever happens", async () => {
		vi.useFakeTimers();
		const stream = await openStream({ userId: "u", organizationId: "o" });
		vi.advanceTimersByTime(STREAM_LIFE * 0.8);
		expect(await isOpen(stream)).toBe(true);
		vi.advanceTimersByTime(STREAM_LIFE * 0.4);
		expect(await isOpen(stream)).toBe(false);
	});

	test("is forgotten once the browser is gone", async () => {
		vi.useFakeTimers();
		const stream = await openStream({ userId: "u", organizationId: "o" });
		stream.leave();
		expect(vi.getTimerCount()).toBe(0);
	});
});

test("any other answer passes as it is", async () => {
	const response = new Response("{}", { headers: { "content-type": "application/json" } });
	const event = { locals: {}, request: new Request("https://app.example/") };
	expect(
		await handleStreams({ event: event as unknown as RequestEvent, resolve: async () => response }),
	).toBe(response);
});

describe("what ends them", () => {
	const inNorth = (userId: string) =>
		openStream({ userId, organizationId: organizationId("north") });

	test("a module switched off or on: everyone's in the organization", async () => {
		const colleague = await inNorth("a colleague");
		const south = await openStream({ userId: "x", organizationId: organizationId("south") });
		const off = { enable: [], disable: ["map"] };
		expect(await as(north.owner, () => submit(setModules, off))).toMatchObject({ status: 200 });
		expect(await isOpen(colleague)).toBe(false);
		expect(await isOpen(south)).toBe(true);
	});

	test("an engineer's account unlinked, or the engineer deleted: that user's", async () => {
		const linked = await value<string>(
			"select user_id from engineer where organization_id = ? and user_id is not null",
			[organizationId("north")],
		);
		const id = String(await value("select id from engineer where user_id = ?", [linked]));
		const engineer = await inNorth(linked);
		const colleague = await inNorth("a colleague");
		await as(north.owner, () => submit(linkEngineerAccount, { id, userId: "" }));
		expect(await isOpen(engineer)).toBe(false);
		expect(await isOpen(colleague)).toBe(true);

		const spare = String(
			await value(
				`insert into engineer
				 (organization_id, name, email, phone, specialty, region, hourly_rate, hired_at, user_id)
				 select organization_id, 'Spare', 'spare@fieldservice.example', phone, specialty, region,
				 hourly_rate, hired_at, ? from engineer where id = ? returning id`,
				[linked, id],
			),
		);
		const again = await inNorth(linked);
		const deleted = await as(north.owner, () => submit(deleteEngineer, { id: spare }));
		expect(deleted.status).toBeLessThan(400);
		expect(await isOpen(again)).toBe(false);
	});
});
