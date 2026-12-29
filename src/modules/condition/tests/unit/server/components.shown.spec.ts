/**
 * The component dialog may only replace what it loaded and showed: a component keeps the checklist
 * points and the article that weren't there to edit, whatever the reason (a module that's off, or
 * whose read failed, while the dialog opened or while it's saved). In SHLTR's office, on the unit
 * page's own data, sent as the dialog sends it.
 */
import { beforeAll, expect, test, vi } from "vite-plus/test";

import { getUnitComponents, saveComponent } from "#modules/condition/components.remote.ts";
import {
	as,
	data,
	organizationId,
	rows,
	shltr,
	submit,
	value,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";

const jan = shltr.member;
let serialNumber: string;

beforeAll(async () => {
	serialNumber = await value<string>(
		`select e.serial_number from equipment e join component c on c.equipment_id = e.id
		 where c.number = 'OC-1041' and c.organization_id = ?`,
		[organizationId("shltr")],
	);
});

/** What the unit's page has of the component OC-1041. */
async function shown() {
	const card = await as(jan, () => data(getUnitComponents, serialNumber));
	return card.components.find((part) => part.number === "OC-1041")!;
}

/** Saves the dialog that `part` opened, with `changes`. */
const save = (part: Awaited<ReturnType<typeof shown>>, changes: object) =>
	as(jan, () =>
		submit(saveComponent, {
			serialNumber,
			id: String(part.id),
			version: String(part.version),
			name: part.name,
			materialId: part.article ? String(part.article.id) : "",
			checkpointIds: part.checkpointIds.map(String),
			shownMaterialIds: part.article ? String(part.article.id) : "",
			shownCheckpointIds: part.checkpointIds.join(","),
			...changes,
		}),
	);

/** The component's article and points, as stored. */
async function stored(id: number) {
	const [{ material_id }] = await rows<{ material_id: number | null }>(
		`select material_id from component where id = ?`,
		[id],
	);
	const points = await rows<{ template_item_id: number }>(
		`select template_item_id from component_checkpoint where component_id = ? order by 1`,
		[id],
	);
	return { article: material_id, points: points.map((point) => point.template_item_id) };
}

/** Runs `work` while every read of `table`'s `column` fails. */
async function failing<T>(table: string, column: string, work: () => Promise<T>) {
	const logged = vi.spyOn(console, "error").mockImplementation(() => {});
	await rows(`alter table "${table}" rename column "${column}" to "gone"`);
	try {
		return await work();
	} finally {
		await rows(`alter table "${table}" rename column "gone" to "${column}"`);
		expect(logged).toHaveBeenCalled();
		logged.mockRestore();
	}
}

test("points that failed to load are kept", async () => {
	const part = await shown();
	const before = await stored(part.id);
	expect(before.points).toHaveLength(2);
	const opened = await failing("checklist_template_item", "text", shown);
	expect(opened.checkpointIds).toEqual([]);
	expect((await save(opened, { name: "Veerpakket" })).status).toBe(200);
	expect(await stored(part.id)).toEqual(before);
	expect((await shown()).name).toBe("Veerpakket");
});

test("points that were shown are kept when they can't be read while saving", async () => {
	const part = await shown();
	const before = await stored(part.id);
	const answer = await failing("checklist_template_item", "text", () =>
		save(part, { name: "Veer" }),
	);
	expect(answer.status).toBe(200);
	expect(await stored(part.id)).toEqual(before);
});

test("an article that failed to load, or whose module is off, is kept", async () => {
	const part = await shown();
	const before = await stored(part.id);
	expect(before.article).not.toBeNull();
	const failed = await failing("material", "sku", shown);
	expect(failed.article).toBeNull();
	expect((await save(failed, { name: "Veer links" })).status).toBe(200);
	expect(await stored(part.id)).toEqual(before);

	await withoutModule("shltr", "materials", async () => {
		const off = await shown();
		expect(off.article).toBeNull();
		expect((await save(off, { name: "Veer rechts" })).status).toBe(200);
	});
	expect(await stored(part.id)).toEqual(before);
});

test("what was shown is still taken off", async () => {
	const part = await shown();
	const [first] = part.checkpointIds;
	expect((await save(part, { checkpointIds: [String(first)], materialId: "" })).status).toBe(200);
	expect(await stored(part.id)).toEqual({ article: null, points: [first] });
	const again = await shown();
	expect((await save(again, { checkpointIds: [] })).status).toBe(200);
	expect(await stored(part.id)).toEqual({ article: null, points: [] });
});
