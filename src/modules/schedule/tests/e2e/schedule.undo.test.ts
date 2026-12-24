/**
 * Undo on the schedule board: Ctrl/Cmd+Z after a drag, and Undo on the toast of the dialog, put the
 * order back in its place without a reload; a reported order's toast says why it offers none; a drop
 * in its own cell does nothing. What an undo restores and refuses is `undo.spec.ts`'s; the toast
 * itself `undo-toast.svelte.spec.ts`'s.
 */
import type { Request } from "playwright";
import { afterEach, beforeAll, expect, test } from "vite-plus/test";

import { fixture, organizations, quiet, useApp, users } from "#e2e/app.ts";

import {
	activeEngineers,
	dayKey,
	orderByNumber,
	pageLocators,
	seconds,
	weekday,
} from "./helpers.ts";

const { north } = organizations;
const app = useApp({ user: users.planner });
const { backlog, cell, drag, openDialog } = pageLocators(app);

const number = "ORD-2026-98771";
let engineers: { id: number; name: string }[];

beforeAll(async () => {
	engineers = await activeEngineers(north.id);
});

afterEach(async () => {
	await fixture('delete from "order" where organization_id = ? and number = ?', [north.id, number]);
});

/** An order without materials, so no other test's stock matters; from the backlog if not placed. */
async function place(placed?: { engineerId: number; at: Date; status?: string }) {
	const [{ id }] = await fixture<{ id: number }>(
		`insert into "order"(organization_id, number, customer_id, type, status, priority, description,
		   engineer_id, scheduled_for)
		 select organization_id, ?, id, 'inspection', ?, 'urgent', 'Undo test', ?, ?
		 from customer where organization_id = ? limit 1 returning id`,
		[
			number,
			placed ? (placed.status ?? "scheduled") : "quote",
			placed?.engineerId ?? null,
			placed ? seconds(placed.at) : null,
			north.id,
		],
	);
	return id;
}

/** Opens the board, marked to tell that it wasn't reloaded (the mark would be gone). */
async function open() {
	await app.go("/schedule");
	await app.page.evaluate(() => Object.assign(window, { undoMarker: true }));
}
const marked = () => app.page.evaluate(() => "undoMarker" in window);
const card = `[data-order="${number}"]`;
const toast = (text: string) => app.page.locator("[data-sonner-toast]").filter({ hasText: text });
const stored = () => orderByNumber(number, north.id);

test("Ctrl/Cmd+Z after dragging an order to another engineer puts it back", async () => {
	const [first, second] = engineers;
	await place({ engineerId: first.id, at: weekday(2, 13, 30) });
	await open();
	const before = await stored();
	const from = cell(first.name, weekday(2)).locator(card);
	const target = cell(second.name, weekday(4));

	await drag(from, target);
	await target.locator(card).waitFor();
	await toast(`${number}: ${second.name}`).getByRole("button", { name: "Undo" }).waitFor();
	expect(await stored()).toMatchObject({ engineer_id: second.id });

	await app.page.keyboard.press("ControlOrMeta+z");
	await app.toast("Undone");
	await from.waitFor();
	expect(await target.locator(card).count()).toBe(0);
	expect(await stored()).toEqual(before);
	expect(await marked()).toBe(true);
});

test("planned in the dialog, Ctrl/Cmd+Z puts an order back in the backlog as a quote", async () => {
	const [engineer] = engineers;
	await place();
	await open();
	const dialog = await openDialog(number);
	await dialog.getByLabel("Engineer", { exact: true }).selectOption(String(engineer.id));
	await dialog.getByLabel("Date").fill(dayKey(weekday(3)));
	await app.submit(dialog.getByRole("button", { name: "Schedule" }));
	await dialog.waitFor({ state: "hidden" });
	const planned = cell(engineer.name, weekday(3)).locator(card);
	await planned.waitFor();
	await toast(`${number} scheduled for`).getByRole("button", { name: "Undo" }).waitFor();
	expect(await stored()).toMatchObject({ status: "scheduled", engineer_id: engineer.id });

	await app.page.keyboard.press("ControlOrMeta+z");
	await app.toast("Undone");
	await backlog().locator(card).waitFor();
	expect(await planned.count()).toBe(0);
	expect(await stored()).toMatchObject({ status: "quote", engineer_id: null, scheduled_for: null });
	expect(await marked()).toBe(true);
});

test("a reported order's move says why it can't be undone, without Undo", async () => {
	const [first, second] = engineers;
	const id = await place({ engineerId: first.id, at: weekday(2, 13, 30) });
	await fixture(
		"insert into order_request(organization_id, order_id, reporter_name) values(?, ?, 'Reporter')",
		[north.id, id],
	);
	await open();
	const target = cell(second.name, weekday(3));
	await drag(cell(first.name, weekday(2)).locator(card), target);
	const told = toast(`${number} can't be undone: the customer reported it and is told of changes`);
	await told.waitFor();
	expect(await told.getByRole("button", { name: "Undo" }).count()).toBe(0);
	await target.locator(card).waitFor();
});

test("a quote dropped in its own cell stays as it is, also when its time has seconds", async () => {
	const { page } = app;
	const [engineer] = engineers;
	const at = weekday(2, 9);
	at.setSeconds(20);
	await place({ engineerId: engineer.id, at, status: "quote" });
	await open();
	const before = await stored();
	const own = cell(engineer.name, weekday(2));
	const sent: string[] = [];
	const onrequest = (request: Request) => {
		if (request.method() === "POST" && request.url().includes("moveOrder"))
			sent.push(request.url());
	};
	page.on("request", onrequest);
	try {
		await own.locator(card).dragTo(own);
		await quiet(page);
	} finally {
		page.off("request", onrequest);
	}
	expect(sent).toEqual([]);
	expect(await stored()).toEqual(before);
	expect(await toast(number).count()).toBe(0);
	await own.locator(card).waitFor();
});
