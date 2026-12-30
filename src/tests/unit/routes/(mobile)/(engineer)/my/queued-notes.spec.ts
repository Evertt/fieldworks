import { test, expect, vi } from "vite-plus/test";

import { getMyOrder, sendQueuedNote } from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import { deliver, type Pending } from "#routes/(mobile)/(engineer)/note-outbox.ts";
import { as, call, data, north, south, rows, value } from "#unit/lib/server/harness/index.ts";

test("losing the acknowledgement and retrying writes one note and announces it once", async () => {
	const [{ id, number }] = await rows<{ id: number; number: string }>(
		`select o.id,o.number from "order" o join engineer e on o.engineer_id=e.id join user u on e.user_id=u.id where u.email=? and o.status='in_progress' limit 1`,
		[north.engineer.email],
	);
	const owner = (await as(north.engineer, () => data(getMyOrder, number))).noteOwner;
	const note = { id: String(id), number, owner, text: "offline sample", key: crypto.randomUUID() };
	const send = (patch: Partial<typeof note> = {}) =>
		as(north.engineer, () => call(sendQueuedNote, { ...note, ...patch }));
	expect((await send({ owner: "other" })).status).toBe(400);
	expect((await send({ number: "other" })).status).toBe(400);
	expect((await as(south.owner, () => call(sendQueuedNote, note))).status).toBe(403);
	expect((await send()).data).toBe(note.key);
	expect((await send()).data).toBe(note.key);
	expect((await send({ text: "changed" })).status).toBe(400);
	expect(await value("select count(*) from order_note where client_key=?", [note.key])).toBe(1);
	expect(
		await value("select count(*) from activity where action='note_added' and note=?", [note.text]),
	).toBe(1);
});

test("lost response, restart, wrong identity, held rejection and explicit retry", async () => {
	const item: Pending = {
		key: "intent",
		scope: "app",
		owner: "north",
		text: "note",
		id: "1",
		number: "X",
		held: false,
		created: 1,
	};
	const store = {
		list: async () => [item],
		hold: async () => {
			item.held = true;
		},
		add: vi.fn(),
		remove: vi.fn(),
	};
	const send = vi
		.fn()
		.mockRejectedValueOnce(new TypeError("lost"))
		.mockResolvedValueOnce("wrong")
		.mockRejectedValueOnce({ status: 404 })
		.mockResolvedValueOnce("intent");
	await deliver(store, "south", "app", send);
	await deliver(store, "north", "other", send);
	expect(send).not.toHaveBeenCalled();
	for (let i = 0; i < 4; i++) await deliver(store, "north", "app", send);
	expect(send).toHaveBeenCalledTimes(3);
	expect(store.remove).not.toHaveBeenCalled();
	await deliver(store, "north", "app", send, "intent");
	expect(store.remove).toHaveBeenCalledWith("intent");
});
