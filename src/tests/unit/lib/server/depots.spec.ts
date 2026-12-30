import { expect, test } from "vite-plus/test";

import { mayChange } from "#lib/server/access/index.ts";
import { readDepots } from "#lib/server/depots.ts";
import {
	deleteDepot,
	getDepotSettings,
	setDepot,
} from "#routes/(app)/settings/depots/depots.remote.ts";
import { as, call, data, north, rows, south, submit } from "#unit/lib/server/harness/index.ts";

const base = {
	name: "Office",
	address: "Example 1, Ede",
	latitude: 52.041,
	longitude: 5.669,
};
const create = { ...base, id: "", version: "0", confirmed: true };

test("only a manager can publish a confirmed depot to this organization's office and engineers", async () => {
	await as(north.owner, async () => {
		expect(await readDepots()).toEqual([]);
		for (const bad of [
			{ confirmed: undefined },
			{ confirmed: false },
			{ name: " " },
			{ address: "" },
			{ latitude: 91 },
			{ latitude: undefined },
			{ longitude: -181 },
			{ longitude: Number.NaN },
		]) {
			expect((await submit(setDepot, { ...create, ...bad })).status).toBe(400);
		}
		expect(await readDepots()).toEqual([]);
		expect((await submit(setDepot, create)).status).toBe(200);
		expect((await submit(setDepot, { ...create, name: " office " })).status).toBe(400);
	});

	const [saved] = await as(north.admin, () => data(getDepotSettings));
	const { id, version } = saved;
	const edit = { ...create, id: String(id), version: String(version), latitude: 52.045 };
	for (const person of [north.member, north.engineer, north.customer]) {
		await as(person, async () => {
			expect(await readDepots()).toEqual(person === north.customer ? [] : [{ ...base, id }]);
			expect(await mayChange({ type: "depot", id })).toBe(false);
			expect((await call(getDepotSettings)).status).not.toBe(200);
			expect((await submit(setDepot, edit)).status).not.toBe(200);
			expect((await submit(deleteDepot, { id: edit.id })).status).not.toBe(200);
		});
	}
	await as(south.owner, async () => {
		expect(await data(getDepotSettings)).toEqual([]);
		expect((await submit(setDepot, edit)).status).toBe(404);
		expect((await submit(deleteDepot, { id: edit.id })).status).toBe(404);
		expect((await submit(setDepot, create)).status).toBe(200);
	});
	await as(north.admin, async () => {
		expect(await mayChange({ type: "depot", id })).toBe(true);
		expect((await submit(setDepot, { ...edit, address: "New 2", confirmed: false })).status).toBe(
			400,
		);
		expect((await submit(setDepot, edit)).status).toBe(200);
		expect((await submit(setDepot, { ...edit, longitude: 0 })).status).toBe(400);
	});
	expect(await as(north.engineer, readDepots)).toEqual([{ ...base, id, latitude: edit.latitude }]);
	expect(await as(south.engineer, readDepots)).toMatchObject([base]);
	expect(
		await rows(
			"select action from activity where subject_type='depot' and subject_id=? order by id",
			[String(id)],
		),
	).toEqual([{ action: "created" }, { action: "updated" }]);
});
