import { beforeAll, beforeEach, expect, test, vi } from "vite-plus/test";

import type { UndoOffer } from "#lib/activity/undo.ts";
import { bulkSetEquipmentStatus } from "#lib/equipment/list/equipment-list.remote.ts";
import { unitStatus } from "#lib/equipment/server/operations.ts";
import type { EquipmentStatus } from "#lib/models.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { isNewest } from "#lib/server/activity/version.ts";
import { idInTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { equipment } from "#lib/server/db/schema.ts";
import * as lists from "#lib/server/lists/index.ts";
import { notificationsFor } from "#lib/server/notifications/notifications.ts";
import { Refused } from "#lib/server/refused.ts";
import { defineOperation, type Applied, type CapturedRow } from "#lib/server/undo/operation.ts";
import { newBatch, offerOf, runIn, runOperation } from "#lib/server/undo/run.ts";
import { undoToken } from "#lib/server/undo/undo.ts";
import { getOpenOffers, undo } from "#routes/office/undo.remote.ts";
import {
	as,
	call,
	data,
	north,
	organizationId,
	rows,
	south,
	value,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";
import { freezeNow } from "#unit/temporal-support.ts";

import { tenantDump } from "./round-trip.test-support.ts";

const org = organizationId("north");
const ids: number[] = [];
const status = (id: number) =>
	value<EquipmentStatus>("select status from equipment where id = ?", [id]);
const steps = (token: string) =>
	value<number>("select count(*) from undo_step where organization_id = ? and token = ?", [
		org,
		token,
	]);
const change = (selected = ids, to: EquipmentStatus = "decommissioned", actor = north.owner) =>
	as(actor, () => data(bulkSetEquipmentStatus, { target: { ids: selected }, status: to }));
const back = (token: string, actor = north.owner) => as(actor, () => call(undo, { token }));
const offers = (actor = north.owner) => as(actor, () => data(getOpenOffers));
const age = (token: string, seconds: number) =>
	rows(
		"update undo_step set expires_at = expires_at - ?, created_at = created_at - ? where organization_id = ? and token = ?",
		[seconds * 1000, seconds, org, token],
	);

beforeAll(async () => {
	for (const { id } of await rows<{ id: number }>(
		"select id from equipment where organization_id = ? order by id limit 13",
		[org],
	))
		ids.push(id);
	expect(ids).toHaveLength(13);
});
beforeEach(async () => {
	await rows("update equipment set status='operational' where organization_id = ?", [org]);
	await rows("update equipment set status='needs_service' where id = ?", [ids[1]]);
});

test("three units go back to their own status, reversing their log changes without notifying a colleague", async () => {
	await change([ids[0]], "out_of_service", north.member);
	const before = await tenantDump(org);
	const first = await value<number>("select coalesce(max(id),0) from activity");
	const bell = () =>
		as(north.member, async () => (await notificationsFor("office")).matching(20, first));
	const result = await change(ids.slice(0, 3));
	expect((await bell()).length).toBeGreaterThan(0);
	expect(result).toMatchObject({ done: 3, undo: { token: expect.any(String), records: 3 } });
	expect(await back(result.undo!.token)).toMatchObject({
		status: 200,
		data: { done: 3, skipped: [] },
	});
	expect(await tenantDump(org)).toEqual(before);
	const entries = await rows<{ action: string; undone_at: number | null; changes: string }>(
		"select * from activity where id > ? order by id",
		[first],
	);
	expect(entries.map((e) => e.action)).toEqual([
		"updated",
		"updated",
		"updated",
		"undone",
		"undone",
		"undone",
	]);
	for (const [i, e] of entries.slice(0, 3).entries()) {
		expect(e.undone_at).not.toBeNull();
		expect(JSON.parse(entries[5 - i].changes).status).toEqual(
			JSON.parse(e.changes).status.reverse(),
		);
	}
	expect(await bell()).toEqual([]);
});

test("only changes count, and another planner's later change stays", async () => {
	const selected = ids.slice(0, 3);
	const result = await change(selected, "operational");
	expect(result).toMatchObject({ done: 1, undo: { records: 1 } });
	expect(await change(selected, "operational")).toEqual({ done: 0, skipped: [], missing: 0 });
	const { undo: offer } = await change(selected);
	await change([ids[0]], "needs_service", north.member);
	expect(await back(offer!.token)).toMatchObject({
		status: 200,
		data: { done: 2, skipped: [{ reason: expect.stringContaining("Pieter") }] },
	});
	expect(await status(ids[0])).toBe("needs_service");
});

test("an intervening change that was undone no longer blocks", async () => {
	const a = await change([ids[2]]);
	const b = await change([ids[2]], "needs_service", north.member);
	expect(await back(b.undo!.token, north.member)).toMatchObject({ status: 200 });
	expect(await back(a.undo!.token)).toMatchObject({ status: 200 });
	expect(await status(ids[2])).toBe("operational");
});

test("an offer runs until the server's end of it, counted from the start of its own request", async () => {
	const ends = (token: string) =>
		value<number>("select max(expires_at) from undo_step where organization_id = ? and token = ?", [
			org,
			token,
		]);
	/** Asks, and checks that `runsFor` after its start isn't later than the end, nor much earlier. */
	async function asked<T>(ask: () => Promise<T>, offerIn: (answer: T) => UndoOffer | undefined) {
		const sentAt = Date.now();
		const answer = await ask();
		const took = Date.now() - sentAt;
		const { token, runsFor } = offerIn(answer)!;
		const end = await ends(token);
		expect(sentAt + runsFor).toBeLessThanOrEqual(end);
		expect(sentAt + runsFor).toBeGreaterThanOrEqual(end - took);
		return token;
	}
	const token = await asked(
		() => change(ids.slice(0, 3)),
		({ undo }) => undo,
	);
	await age(token, 20);
	await asked(offers, (open) => open.find((each) => each.token === token));
	expect((await offers()).find((each) => each.token === token)!.runsFor).toBeLessThanOrEqual(
		10_000,
	);
});

test("a slow bulk change keeps its whole window", async ({ onTestFinished }) => {
	onTestFinished(() => {
		vi.restoreAllMocks();
	});
	const offer = await as(north.owner, async () => {
		const batch = newBatch();
		await runOperation(unitStatus, { id: ids[5], to: "decommissioned" }, { batch });
		freezeNow(Temporal.Now.instant().add({ seconds: 40 }));
		return offerOf(batch);
	});
	expect(offer!.runsFor).toBeGreaterThanOrEqual(70_000);
});

test("open offers and undo belong to this user in this tenant, once", async () => {
	const offer = (await change([ids[3]])).undo!;
	expect(await offers()).toContainEqual({
		token: offer.token,
		records: 1,
		runsFor: expect.any(Number),
		label: expect.any(String),
	});
	for (const actor of [north.member, south.owner]) {
		expect(await offers(actor)).not.toContainEqual(expect.objectContaining({ token: offer.token }));
		expect(await back(offer.token, actor)).toMatchObject({ status: 400 });
	}
	expect(await back(offer.token)).toMatchObject({ status: 200 });
	expect(await back(offer.token)).toMatchObject({ status: 400 });
	expect(await offers()).not.toContainEqual(expect.objectContaining({ token: offer.token }));
});

test("the server allows a request in flight after the offer disappears", async () => {
	const { token } = (await change([ids[4]])).undo!;
	await age(token, 32);
	expect(await offers()).not.toContainEqual(expect.objectContaining({ token }));
	expect(await back(token)).toMatchObject({ status: 200 });
});

test("expired, running and abandoned steps", async ({ onTestFinished }) => {
	freezeNow(Temporal.Now.instant());
	onTestFinished(() => {
		vi.restoreAllMocks();
	});
	const { token } = (await change([ids[4]])).undo!;
	expect(await offers()).toContainEqual(expect.objectContaining({ token }));
	await age(token, 36);
	expect(await offers()).not.toContainEqual(expect.objectContaining({ token }));
	expect(await back(token)).toMatchObject({ status: 400 });
	const batch = newBatch();
	await age(token, 61);
	await as(north.owner, () =>
		runOperation(unitStatus, { id: ids[5], to: "needs_service" }, { batch }),
	);
	expect(await steps(token)).toBe(0);
	expect(await back(batch.token)).toMatchObject({ status: 400 });
	for (const key of [token, batch.token])
		expect(await offers()).not.toContainEqual(expect.objectContaining({ token: key }));
	await age(batch.token, 599);
	await change([ids[6]]);
	expect(await steps(batch.token)).toBe(1);
	await age(batch.token, 1);
	await change([ids[6]], "operational");
	expect(await steps(batch.token)).toBe(0);
});

test("the last ten refusals come before the whole batch's window starts", async () => {
	let count = 0;
	const result = await as(north.owner, () =>
		lists.bulkChange(
			{ ids },
			{
				table: equipment,
				label: equipment.serialNumber,
				change: async ({ id }, batch) => {
					if (++count > 3) throw new Refused("Skipped");
					const ran = await runOperation(unitStatus, { id, to: "out_of_service" }, { batch });
					if (count === 1) await age(batch.token, 60);
					return ran;
				},
			},
		),
	);
	expect(result.skipped).toHaveLength(10);
	expect(result.undo?.records).toBe(3);
	expect(await back(result.undo!.token)).toMatchObject({ status: 200, data: { done: 3 } });
});

test("two simultaneous requests put each unit back once", async () => {
	const { token } = (await change(ids.slice(7, 10))).undo!;
	const start = await value<number>("select max(id) from activity");
	const answers = await Promise.all([back(token), back(token)]);
	expect(answers.map((a) => a.status)).toContain(200);
	expect(
		await rows(
			"select subject_id from activity where id>? and action='undone' order by subject_id",
			[start],
		),
	).toEqual(
		ids
			.slice(7, 10)
			.map(String)
			.sort()
			.map((subject_id) => ({ subject_id })),
	);
	expect(await steps(token)).toBe(0);
});

test("switching modules refuses the step without losing it", async () => {
	const { token } = (await change([ids[10]])).undo!;
	await withoutModule("north", "materials", async () =>
		expect(await back(token)).toMatchObject({ status: 400 }),
	);
	expect(await back(token)).toMatchObject({ status: 200 });
});

function example(kind: "second" | "other" | "final" | "rows") {
	return defineOperation({
		...unitStatus,
		name: "example",
		async apply(
			tx,
			input: Parameters<typeof unitStatus.apply>[1],
		): Promise<Applied<{ status: EquipmentStatus }> | undefined> {
			const applied = await unitStatus.apply(
				tx,
				kind === "other" ? { ...input, id: ids[12] } : input,
			);
			if (!applied) return;
			if (kind === "second")
				await recordActivity(tx, { subject: applied.subject, action: "updated" });
			if (kind === "final") return { ...applied, undoable: "customer_told" as const };
			if (kind === "rows")
				return {
					...applied,
					rows: [{ table: "example", cleared: false, values: { id: input.id } }],
				};
			return applied;
		},
	});
}

test.each(["second", "other", "final"] as const)(
	"a %s change is final and required rolls it back",
	async (kind) => {
		const id = ids[11];
		const input = { id, to: "out_of_service" as const };
		const operation = example(kind);
		await as(north.owner, async () => {
			await expect(runOperation(operation, input, { required: true })).rejects.toThrow(Refused);
			expect(await status(kind === "other" ? ids[12] : id)).toBe("operational");
			expect(await runOperation(operation, input)).toEqual({
				changed: true,
				final: kind === "final" ? "customer_told" : "more_changed",
			});
		});
	},
);

test("bulk counts a final change separately from the offer", async () => {
	const result = await as(north.owner, () =>
		lists.bulkChange(
			{ ids: ids.slice(11) },
			{
				table: equipment,
				label: equipment.serialNumber,
				change: ({ id }, batch) =>
					runOperation(
						id === ids[11] ? example("final") : unitStatus,
						{ id, to: "needs_service" },
						{ batch },
					),
			},
		),
	);
	expect(result).toMatchObject({
		done: 2,
		undo: { records: 1 },
		final: [{ label: expect.any(String), reason: "customer_told" }],
	});
});

test("undo reads kept rows before consuming them, and a refusal rolls the whole step back", async () => {
	const id = ids[11];
	const op = example("rows");
	await as(north.owner, async () => {
		const { token } = (await runOperation(op, { id, to: "out_of_service" })).undo!;
		const kept = () =>
			rows(
				"select * from deletion_row join deletion on deletion.id=deletion_row.deletion_id join undo_step on undo_step.deletion_id=deletion.id where undo_step.organization_id=? and token=?",
				[org, token],
			);
		const before = await kept();
		expect(before).toHaveLength(1);
		await expect(
			undoToken(token, [
				{
					name: op.name,
					async undo(tx, step) {
						const captured: CapturedRow = { table: "example", cleared: false, values: { id } };
						expect(step.rows).toEqual([captured]);
						await tx
							.update(equipment)
							.set({ status: "needs_service" })
							.where(idInTenant(equipment, id));
						throw new Refused("Halfway");
					},
				},
			]),
		).rejects.toThrow("Halfway");
		expect(await kept()).toEqual(before);
		expect(await status(id)).toBe("out_of_service");
		expect((await undoToken(token, [op])).done).toBe(1);
		expect(await value("select count(*) from deletion_row")).toBe(0);
		expect(await status(id)).toBe("operational");
	});
});

test("runIn keeps the change and its step inside the caller's transaction", async () => {
	let token = "";
	await as(north.owner, async () => {
		await expect(
			db.transaction(async (tx) => {
				const result = await runIn(tx, unitStatus, { id: ids[0], to: "needs_service" });
				token = result.undo!.token;
				throw new Refused("Rollback");
			}),
		).rejects.toThrow("Rollback");
	});
	expect(await steps(token)).toBe(0);
	expect(await status(ids[0])).toBe("operational");
});

test("a final change still keeps its deletion, with every row in order", async () => {
	const id = ids[0];
	const op = defineOperation({
		...unitStatus,
		async apply(tx, input: Parameters<typeof unitStatus.apply>[1]) {
			const applied = await unitStatus.apply(tx, input);
			if (!applied) return;
			return {
				...applied,
				undoable: "customer_told" as const,
				rows: Array.from({ length: 40 }, (_, i) => ({
					table: "example",
					cleared: i === 0,
					values: { i },
				})),
			};
		},
	});
	const result = await as(north.owner, () => runOperation(op, { id, to: "needs_service" }));
	expect(result).toEqual({ changed: true, final: "customer_told" });
	expect(
		await rows(
			'select position, "values", cleared from deletion_row where organization_id=? order by position',
			[org],
		),
	).toEqual(
		Array.from({ length: 40 }, (_, i) => ({
			position: i,
			values: JSON.stringify({ i }),
			cleared: Number(i === 0),
		})),
	);
});

test("only orders count their parts, except photos and notes", async () => {
	const log = (type: string, action: string, parent: string | null = null) =>
		value<number>(
			"insert into activity (organization_id,user_name,action,subject_type,subject_id,subject_label,parent_type,parent_id) values (?, '', ?, ?, '1', 'Example', ?, '1') returning id",
			[org, action, type, parent],
		);
	const newest = (type: string, entry: number) =>
		as(north.owner, () => db.transaction((tx) => isNewest(tx, { type, id: 1 }, entry)));
	const order = await log("order", "updated");
	const unit = await log("equipment", "updated");
	await log("order", "note_added");
	await log("order_photo", "created", "order");
	await log("component", "updated", "equipment");
	expect(await newest("order", order)).toBe(true);
	expect(await newest("equipment", unit)).toBe(true);
	const part = await log("checklist", "updated", "order");
	expect(await newest("order", order)).toBe(false);
	expect(await newest("order", part)).toBe(true);
});

test("an unexpected error in the middle skips only that step and still refreshes requested lists", async ({
	onTestFinished,
}) => {
	const selected = ids.slice(0, 3);
	const { token } = (await change(selected)).undo!;
	const [first, middle, last] = await rows<{ id: number; label: string }>(
		"select subject_id as id,subject_label as label from undo_step where undo_step.organization_id=? and token=? order by undo_step.id desc",
		[org, token],
	);
	const failure = new Error("Unexpected inverse failure");
	const restore = unitStatus.undo.bind(unitStatus);
	const logged = vi.spyOn(console, "error").mockImplementation(() => {});
	const refresh = vi.spyOn(lists, "refreshRequested");
	const inverse = vi.spyOn(unitStatus, "undo").mockImplementation(async (tx, step) => {
		await restore(tx, step);
		if (step.subject.id === middle.id) throw failure;
	});
	onTestFinished(() => {
		vi.restoreAllMocks();
	});
	const skipped = [{ label: middle.label, reason: "Something went wrong" }];
	expect(await back(token)).toMatchObject({
		status: 200,
		refreshed: [],
		data: { done: 2, skipped, undone: [{ id: first.id }, { id: last.id }] },
	});
	expect(refresh).toHaveBeenCalledOnce();
	expect(logged).toHaveBeenCalledWith(failure);
	expect(await steps(token)).toBe(1);
	expect(await status(middle.id)).toBe("decommissioned");
	for (const id of selected.filter((id) => id !== middle.id))
		expect(await status(id)).toBe(id === ids[1] ? "needs_service" : "operational");
	expect(await back(token)).toMatchObject({ status: 200, data: { done: 0, skipped, undone: [] } });
	expect(await steps(token)).toBe(1);
	inverse.mockRestore();
	expect(await back(token)).toMatchObject({
		status: 200,
		data: { done: 1 },
		refreshed: expect.arrayContaining(["getSubjectActivity", "getEquipment"]),
	});
});

test("a bulk undo with one success still leaves per-record refreshes to the feed", async () => {
	const { token } = (await change(ids.slice(0, 2))).undo!;
	await change([ids[0]], "needs_service", north.member);
	expect(await back(token)).toMatchObject({ status: 200, data: { done: 1 }, refreshed: [] });
});

test("a batch whose expiry cannot be saved still reports committed changes", async ({
	onTestFinished,
}) => {
	const logged = vi.spyOn(console, "error").mockImplementation(() => {});
	await rows(
		"create trigger fail_expiry before update of expires_at on undo_step begin select raise(abort,'expiry failed'); end",
	);
	onTestFinished(async () => {
		logged.mockRestore();
		await rows("drop trigger fail_expiry");
	});
	const result = await change(ids.slice(0, 2));
	expect(result).toEqual({ done: 2, skipped: [], missing: 0 });
	expect(logged).toHaveBeenCalledOnce();
	expect(await status(ids[0])).toBe("decommissioned");
	expect(await status(ids[1])).toBe("decommissioned");
});

test("a module enabled after the change also prevents undo", async () => {
	const { token } = (await withoutModule("north", "materials", () => change([ids[10]]))).undo!;
	expect(await back(token)).toMatchObject({ status: 400 });
	expect(await steps(token)).toBe(1);
});

test("a mismatched deletion is final and identifies the actual subject", async () => {
	const actual = ids[1];
	const withRows = example("rows");
	const op = defineOperation({
		...withRows,
		async apply(tx, input: Parameters<typeof unitStatus.apply>[1]) {
			return withRows.apply(tx, { ...input, id: actual });
		},
	});
	const result = await as(north.owner, () =>
		runOperation(op, { id: ids[0], to: "out_of_service" }),
	);
	expect(result).toEqual({ changed: true, final: "more_changed" });
	expect(
		await value(
			"select d.subject_id from deletion d join activity a on a.id=d.entry_id and a.organization_id=d.organization_id and a.subject_id=cast(d.subject_id as text) where d.organization_id=? order by d.id desc limit 1",
			[org],
		),
	).toBe(actual);
});
