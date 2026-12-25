/**
 * The engineer's moves of an order (`transitionOrder()`): setting out, starting and completing it
 * with the sign-off. The office's and invoicing's are in `lifecycle.spec.ts`.
 */
// First: what it mocks is imported below.
import "./lifecycle.mocks.test-support.ts";
import { eq } from "drizzle-orm";
import { describe, expect, test } from "vite-plus/test";

import { transitionOrder } from "#lib/orders/server/lifecycle.ts";
import { db } from "#lib/server/db/index.ts";
import { order } from "#lib/server/db/schema.ts";

import {
	logged,
	parts,
	told,
	orderIn,
	stored,
	refusal,
	asEngineer,
	signoff,
	storedSignoff,
} from "./lifecycle.mocks.test-support.ts";

describe("depart: the engineer sets out for a scheduled job", () => {
	test("it's then on the way, with the modules following; logged as departed, the reporter told", async () => {
		const { id, number } = await orderIn("scheduled", { engineerId: 1 });
		asEngineer();
		expect(await db.transaction((tx) => transitionOrder(tx, { verb: "depart", id }))).toEqual({
			id,
			number,
		});
		expect(await stored(id)).toMatchObject({ status: "on_the_way", completedAt: null });
		expect(parts).toHaveBeenCalledWith(
			expect.objectContaining({
				kind: "decision",
				before: { status: "scheduled" },
				status: "on_the_way",
			}),
		);
		expect(logged).toHaveBeenCalledWith(
			expect.objectContaining({ action: "departed", after: { status: "on_the_way" } }),
		);
		expect(told).toHaveBeenCalledWith(id, "on_the_way");
	});

	test("then they start it as before", async () => {
		const { id } = await orderIn("on_the_way", { engineerId: 1 });
		asEngineer();
		await db.transaction((tx) => transitionOrder(tx, { verb: "start", id }));
		expect(await stored(id)).toMatchObject({ status: "in_progress" });
		// Starting isn't a change the customer follows.
		expect(told).not.toHaveBeenCalled();
	});

	test("only a scheduled job, and only their own", async () => {
		const { id } = await orderIn("in_progress", { engineerId: 1 });
		asEngineer();
		expect(
			await refusal(() => db.transaction((tx) => transitionOrder(tx, { verb: "depart", id }))),
		).toEqual(["This order is in progress; it can't be changed here"]);
		const others = await orderIn("scheduled", { engineerId: 4 });
		expect(
			await refusal(() =>
				db.transaction((tx) => transitionOrder(tx, { verb: "depart", id: others.id })),
			),
		).toBe(404);
		expect(await stored(others.id)).toMatchObject({ status: "scheduled" });
		expect(told).not.toHaveBeenCalled();
	});
});

describe("start: the engineer starts a scheduled job", () => {
	test("it's then in progress, with the modules following; logged as work started", async () => {
		const { id, number } = await orderIn("scheduled", { engineerId: 1 });
		asEngineer();
		expect(await db.transaction((tx) => transitionOrder(tx, { verb: "start", id }))).toEqual({
			id,
			number,
		});
		expect(await stored(id)).toMatchObject({ status: "in_progress", completedAt: null });
		expect(parts).toHaveBeenCalledWith(expect.objectContaining({ status: "in_progress" }));
		expect(logged).toHaveBeenCalledWith(
			expect.objectContaining({ action: "work_started", after: { status: "in_progress" } }),
		);
	});

	test("a job under way can't be started again", async () => {
		const { id } = await orderIn("in_progress", { engineerId: 1 });
		asEngineer();
		expect(
			await refusal(() => db.transaction((tx) => transitionOrder(tx, { verb: "start", id }))),
		).toEqual(["This order is in progress; it can't be changed here"]);
	});
});

describe("complete: the engineer completes the job under way, with the sign-off", () => {
	test("it's completed when it's signed, the sign-off stored, logged as completed with the signer", async () => {
		const { id } = await orderIn("in_progress", { engineerId: 1 });
		asEngineer();
		await db.transaction((tx) => transitionOrder(tx, { verb: "complete", id, signoff }));
		const after = await stored(id);
		expect(after.status).toBe("completed");
		expect(await storedSignoff(id)).toMatchObject({
			organizationId: "north",
			signerName: "Mo Visser",
			engineerName: "Eli",
			engineerSignature: "data:image/png;base64,eli",
			userId: "e1",
			signedAt: after.completedAt,
		});
		expect(parts).toHaveBeenCalledWith(expect.objectContaining({ status: "completed" }));
		expect(logged).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "completed",
				after: expect.objectContaining({ status: "completed", signedBy: "Mo Visser" }),
			}),
		);
	});

	test("completed again without the customer's signature, the earlier one is gone, and back", async () => {
		const { id } = await orderIn("in_progress", { engineerId: 1 });
		asEngineer();
		const complete = (signed: typeof signoff | typeof unsigned) =>
			db.transaction((tx) => transitionOrder(tx, { verb: "complete", id, signoff: signed }));
		const unsigned = {
			engineerSignature: signoff.engineerSignature,
			signerName: null,
			signature: null,
			unsignedReason: "Nobody was there",
		};
		const reopen = () => db.update(order).set({ status: "in_progress" }).where(eq(order.id, id));
		await complete(signoff);
		await reopen();
		await complete(unsigned);
		expect(await storedSignoff(id)).toMatchObject(unsigned);
		await reopen();
		await complete(signoff);
		expect(await storedSignoff(id)).toMatchObject({ ...signoff, unsignedReason: null });
	});

	test("a job that isn't started yet is started first", async () => {
		const { id } = await orderIn("scheduled", { engineerId: 1 });
		asEngineer();
		expect(
			await refusal(() =>
				db.transaction((tx) => transitionOrder(tx, { verb: "complete", id, signoff })),
			),
		).toEqual(["Start the job first"]);
		expect(await storedSignoff(id)).toBeUndefined();
	});

	test("is completed at the moment it's signed, whatever date it had", async () => {
		const stale = Temporal.Instant.from("2026-09-01T08:00:00Z");
		const { id } = await orderIn("in_progress", { engineerId: 1, completedAt: stale });
		asEngineer();
		await db.transaction((tx) => transitionOrder(tx, { verb: "complete", id, signoff }));
		const after = await stored(id);
		expect(after.completedAt).not.toEqual(stale);
		expect(after.completedAt).toEqual((await storedSignoff(id)).signedAt);
	});
});
