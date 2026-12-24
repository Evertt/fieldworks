import { describe, expect, it } from "vite-plus/test";

import {
	announceChange,
	changedAt,
	recordChangedAt,
	watchChanges,
	watchEvery,
	watchSubject,
} from "#lib/server/changes.ts";

/** Lets pending promise callbacks run. */
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("watchChanges", () => {
	it("yields for changes of its types in its organization only", async () => {
		const changes = watchChanges("org-a", ["order"]);
		const seen: number[] = [];
		const done = (async () => {
			for await (const _ of changes) seen.push(seen.length + 1);
		})();
		announceChange("org-b", "order");
		announceChange("org-a", "customer");
		await tick();
		expect(seen).toEqual([]);
		announceChange("org-a", "order");
		await tick();
		expect(seen).toEqual([1]);
		changes.stop();
		await done;
	});

	it("watches from the call on, before the first next()", async () => {
		const changes = watchChanges("org-c", ["order"]);
		announceChange("org-c", "order");
		const first = await Promise.race([changes.next(), tick().then(() => "waiting")]);
		expect(first).toMatchObject({ value: { type: "order" }, done: false });
		changes.stop();
	});

	it("yields once for a burst that came while the consumer was busy", async () => {
		const changes = watchChanges("org-d", ["order"]);
		announceChange("org-d", "order");
		announceChange("org-d", "order");
		announceChange("org-d", "order");
		await changes.next();
		const second = await Promise.race([changes.next(), tick().then(() => "waiting")]);
		expect(second).toBe("waiting");
		changes.stop();
	});
});

describe("watchSubject", () => {
	const anna = { id: "user-anna", name: "Anna" };

	it("yields the changes of its record, with who made them", async () => {
		const changes = watchSubject("org-i", { type: "order", id: "7" });
		const seen: unknown[] = [];
		const done = (async () => {
			for await (const change of changes) seen.push(change);
		})();
		announceChange("org-i", "order", { id: "8", action: "updated", user: anna });
		announceChange("org-i", "customer", { id: "7", action: "updated", user: anna });
		announceChange("org-j", "order", { id: "7", action: "updated", user: anna });
		announceChange("org-i", "order");
		await tick();
		expect(seen).toEqual([]);
		announceChange("org-i", "order", { id: "7", action: "updated", user: anna });
		await tick();
		expect(seen).toEqual([
			{ type: "order", id: "7", action: "updated", user: anna, at: expect.any(Number) },
		]);
		changes.stop();
		await done;
	});

	it("yields the latest of a burst that came while the consumer was busy", async () => {
		const changes = watchSubject("org-k", { type: "order", id: "7" });
		announceChange("org-k", "order", { id: "7", action: "updated", user: anna });
		announceChange("org-k", "order", { id: "7", action: "scheduled", user: anna });
		expect(await changes.next()).toMatchObject({ value: { action: "scheduled" } });
		const second = await Promise.race([changes.next(), tick().then(() => "waiting")]);
		expect(second).toBe("waiting");
		changes.stop();
	});

	it("doesn't carry one record's revocation onto another record's change", async () => {
		const changes = watchChanges("org-q", ["order"]);
		const revokedFrom = [{ audience: "engineer" as const, id: 3 }];
		announceChange("org-q", "order", { id: "1", action: "updated", revokedFrom });
		announceChange("org-q", "order", { id: "2", action: "updated" });
		expect(await changes.next()).toMatchObject({ value: { id: "2" } });
		changes.stop();
		const first = watchChanges("org-r", ["order"]);
		announceChange("org-r", "order", { id: "1", action: "updated", revokedFrom });
		announceChange("org-r", "order", { id: "2", action: "updated" });
		const { value } = await first.next();
		expect(value?.revokedFrom).toBeUndefined();
		first.stop();
	});

	it("keeps type watchers working on announcements that name a record", async () => {
		const changes = watchChanges("org-l", ["order"]);
		announceChange("org-l", "order", { id: "7", action: "updated", user: anna });
		expect(await changes.next()).toMatchObject({ value: { type: "order", id: "7" } });
		changes.stop();
	});
});

describe("watchEvery", () => {
	it("yields every record's latest change of a burst, in the order they came", async () => {
		const changes = watchEvery("org-m", ["order", "customer"]);
		announceChange("org-m", "order", { id: "1", action: "updated" });
		announceChange("org-m", "customer", { id: "1", action: "updated" });
		announceChange("org-m", "order", { id: "1", action: "scheduled" });
		announceChange("org-m", "order");
		announceChange("org-m", "engineer", { id: "1" });
		announceChange("org-n", "order", { id: "2" });
		const { value } = await changes.next();
		expect(value?.map(({ type, id, action }) => [type, id, action])).toEqual([
			["customer", "1", "updated"],
			["order", "1", "scheduled"],
			["order", undefined, undefined],
		]);
		expect(await Promise.race([changes.next(), tick().then(() => "waiting")])).toBe("waiting");
		changes.stop();
	});

	it("keeps a record's revocation when a later change to it replaces its change in a burst", async () => {
		const changes = watchEvery("org-p", ["order"]);
		const revokedFrom = [{ audience: "engineer" as const, id: 3 }];
		announceChange("org-p", "order", { id: "1", action: "updated", revokedFrom });
		announceChange("org-p", "order", { id: "2", action: "updated" });
		announceChange("org-p", "order", { id: "1", action: "scheduled" });
		const { value } = await changes.next();
		expect(value?.map(({ id, revokedFrom }) => [id, revokedFrom])).toEqual([
			["2", undefined],
			["1", revokedFrom],
		]);
		changes.stop();
	});

	it("keeps an update and a message about the same record apart, whichever came first", async () => {
		for (const [organization, actions] of [
			["org-s", ["updated", "office_message", "field_message"]],
			["org-t", ["office_message", "field_message", "updated"]],
		] as const) {
			const changes = watchEvery(organization, ["order"]);
			for (const action of actions) announceChange(organization, "order", { id: "1", action });
			const { value } = await changes.next();
			expect(value?.map(({ action }) => action).toSorted()).toEqual(["field_message", "updated"]);
			changes.stop();
		}
	});

	it("ends when stopped, also while waiting", async () => {
		const changes = watchEvery("org-o", ["order"]);
		const waiting = changes.next();
		changes.stop();
		expect(await waiting).toEqual({ value: undefined, done: true });
	});
});

it("recordChangedAt leaves out the changes an audience isn't told of", () => {
	const record = { type: "order", id: "1" } as const;
	announceChange("org-u", "order", { id: "1", action: "office_message" });
	expect(recordChangedAt("org-u", record, "customer")).toBe(0);
	for (const audience of ["office", "engineer", undefined] as const) {
		expect(recordChangedAt("org-u", record, audience)).toBeGreaterThan(0);
	}
	announceChange("org-u", "order", { id: "1", action: "updated" });
	expect(recordChangedAt("org-u", record, "customer")).toBeGreaterThan(0);
});

it("changedAt answers when a type last changed, 0 if never", () => {
	expect(changedAt("org-g", ["order", "customer"])).toBe(0);
	announceChange("org-g", "customer");
	const at = changedAt("org-g", ["order", "customer"]);
	expect(at).toBeGreaterThan(0);
	expect(changedAt("org-g", ["order"])).toBe(0);
	expect(changedAt("org-h", ["customer"])).toBe(0);
});
