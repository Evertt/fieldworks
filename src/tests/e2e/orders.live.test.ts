/**
 * "Changed by someone else": an order's pages say so when another user changes it while it's
 * open (`<ChangedElsewhere>`, through the tab's feed of changes, `watchTenantChanges`), and not for
 * the user's own changes; and that feed is the one stream the tab needs, however many records it
 * goes through. And the check on save (`refuseIfChanged()`): a form that was open while the order
 * changed is refused, however often it's saved and also after leaving it and coming back, until its
 * latest version is loaded (what counts as a change is `lib/server/activity/version.spec.ts`'s).
 * That a customer's save is announced to its pages, and that another tenant's record can't be watched,
 * is `components/activity/server/activity.spec.ts`'s.
 */
import type { Page, Request } from "playwright";
import { describe, expect, test } from "vite-plus/test";

import { organizations, quiet, rows, userNames, users, useApp, value } from "./app.ts";

const { north } = organizations;
/** Anouk, the admin, has the order open; Pieter, a planner, changes it. */
const anouk = useApp();
const pieter = useApp({ user: users.planner });

/** The notice, once it shows. */
const notice = (page: Page) => page.locator("[data-changed-elsewhere]");

/** Marks the page, to tell that it wasn't reloaded (the mark would be gone). */
const mark = (page: Page) => page.evaluate(() => Object.assign(window, { liveMarker: true }));
const marked = (page: Page) => page.evaluate(() => "liveMarker" in window);

/** Saves an order's edit form with another description, from `page`, and waits for its page. */
async function saveDescription(page: Page, number: string, description: string) {
	await page.getByLabel("Description").fill(description);
	await page.getByRole("button", { name: "Save order" }).click();
	await page.waitForURL((url) => url.pathname === `/orders/${number}`);
	await quiet(page);
}

/** Follows a link to `path` (without a new document), as one on the page would. */
async function follow(page: Page, path: string) {
	await page.evaluate((href) => {
		const link = Object.assign(document.createElement("a"), { href });
		document.body.append(link);
		link.click();
		link.remove();
	}, path);
	await page.waitForURL((url) => url.pathname === path);
	await quiet(page);
}

describe("an order", () => {
	let number: string;

	test("its edit form says when someone else changed it, without reloading", async () => {
		// A quote, which no other test needs, and not the newest order: deleting that would free its
		// number for the next one. Nor one shared with a partner, which stays, nor one of the seed's
		// call-outs (the newest breakdowns), whose response times the contracts' tests look for.
		[{ number }] = await rows<{ number: string }>(
			`select number from "order" where organization_id = ? and status = 'quote'
			 and type <> 'breakdown' and id not in (select order_id from partner_share) order by id desc limit 1 offset 1`,
			[north.id],
		);
		await anouk.go(`/orders/${number}/edit`);
		await mark(anouk.page);
		expect(await notice(anouk.page).count()).toBe(0);

		await pieter.go(`/orders/${number}/edit`);
		await saveDescription(pieter.page, number, "Changed while Anouk had it open");

		await notice(anouk.page).waitFor();
		expect(await notice(anouk.page).innerText()).toContain(`Changed by ${userNames.planner}`);
		expect(await marked(anouk.page)).toBe(true);
	});

	test("reloading shows the latest version, and the notice goes", async () => {
		const { page } = anouk;
		await page.getByLabel("Description").fill("Typed over");
		await notice(page).getByRole("button", { name: "Reload" }).click();
		await notice(page).waitFor({ state: "detached" });
		await expect
			.poll(() => page.getByLabel("Description").inputValue())
			.toBe("Changed while Anouk had it open");
		expect(await marked(page)).toBe(true);
	});

	test("the user's own changes, on another page, say nothing", async () => {
		const { page } = anouk;
		const other = await anouk.anotherTab();
		try {
			await other.goto(new URL(`/orders/${number}/edit`, page.url()).href);
			await quiet(other);
			await saveDescription(other, number, "Anouk's own change");
		} finally {
			await other.context().close();
		}
		expect(
			await value(`select description from "order" where number = ? and organization_id = ?`, [
				number,
				north.id,
			]),
		).toBe("Anouk's own change");

		// Someone else's change after it does show, so the page was still listening.
		await pieter.go(`/orders/${number}/edit`);
		await saveDescription(pieter.page, number, "Pieter's second change");
		await notice(page).waitFor();
		expect(await notice(page).innerText()).toContain(`Changed by ${userNames.planner}`);
	});

	test("its own page says so too, and when it's deleted", async () => {
		await anouk.go(`/orders/${number}`);
		expect(await notice(anouk.page).count()).toBe(0);

		await pieter.go(`/orders/${number}`);
		await pieter.page.getByRole("button", { name: "Delete" }).click();
		await pieter.page.waitForURL((url) => url.pathname === "/orders");
		await quiet(pieter.page);

		await notice(anouk.page).waitFor();
		expect(await notice(anouk.page).innerText()).toContain(`Deleted by ${userNames.planner}`);
		expect(await notice(anouk.page).getByRole("button", { name: "Reload" }).count()).toBe(0);
	});
});

describe("saving an order that changed since its form was opened", () => {
	/** The refusal at the form, with its own Reload. */
	const refusal = (page: Page) => page.getByRole("alert").filter({ hasText: "Load the latest" });
	const description = (page: Page) => page.getByLabel("Description");
	const save = (page: Page) => page.getByRole("button", { name: "Save order" });
	const quantity = (page: Page) => page.getByRole("spinbutton", { name: "Quantity" }).first();
	const stored = (number: string) =>
		value<string>(`select description from "order" where number = ? and organization_id = ?`, [
			number,
			north.id,
		]);

	/** A scheduled order with a line, which no other test here uses. */
	const scheduled = async (offset: number) =>
		(
			await rows<{ number: string }>(
				`select number from "order" o where organization_id = ? and status = 'scheduled'
				 and exists (select 1 from order_line l where l.order_id = o.id)
				 order by id desc limit 1 offset ?`,
				[north.id, offset],
			)
		)[0].number;

	/** Pieter opens the order's form and saves it with another description. */
	async function pieterSaves(number: string, text: string) {
		await pieter.go(`/orders/${number}/edit`);
		await saveDescription(pieter.page, number, text);
	}

	test("is refused, again and again, until the latest version is loaded", async () => {
		const { page } = anouk;
		const number = await scheduled(1);
		await anouk.go(`/orders/${number}/edit`);
		await description(page).fill("Typed by Anouk");
		await pieterSaves(number, "Saved by Pieter");
		await notice(page).waitFor();

		await save(page).click();
		await refusal(page).waitFor();
		expect(await refusal(page).innerText()).toContain(
			`Changed by ${userNames.planner} since you opened this: description`,
		);
		expect(await description(page).inputValue()).toBe("Typed by Anouk");

		// The page reads the order again (a link to the page it's on refreshes it), but the form was
		// still filled from the version before.
		await follow(page, `/orders/${number}/edit`);
		await save(page).click();
		await quiet(page);
		await refusal(page).waitFor();
		expect(page.url()).toContain(`/orders/${number}/edit`);
		expect(await description(page).inputValue()).toBe("Typed by Anouk");
		expect(await stored(number)).toBe("Saved by Pieter");

		await notice(page).getByRole("button", { name: "Reload" }).click();
		await expect.poll(() => description(page).inputValue()).toBe("Saved by Pieter");
		expect(await refusal(page).count()).toBe(0);
		await saveDescription(page, number, "Anouk's, on the latest");
		expect(await stored(number)).toBe("Anouk's, on the latest");
	});

	test("the user's own change in another tab is refused with a Reload of its own", async () => {
		const { page } = anouk;
		const number = await scheduled(2);
		await anouk.go(`/orders/${number}/edit`);
		await description(page).fill("Typed in the first tab");
		const other = await anouk.anotherTab();
		try {
			await other.goto(new URL(`/orders/${number}/edit`, page.url()).href);
			await quiet(other);
			await saveDescription(other, number, "Saved in the second tab");
		} finally {
			await other.context().close();
		}
		await save(page).click();
		await refusal(page).waitFor();
		expect(await refusal(page).innerText()).toContain("You changed this in another tab");
		expect(await notice(page).count()).toBe(0);

		await page.getByRole("button", { name: "Reload" }).click();
		await expect.poll(() => description(page).inputValue()).toBe("Saved in the second tab");
		expect(await refusal(page).count()).toBe(0);
	});

	test.each([
		{
			what: "a description",
			offset: 3,
			field: description,
			typed: "Typed, then left",
			latest: "Saved meanwhile",
		},
		{ what: "a line", offset: 4, field: quantity, typed: "3", latest: undefined },
	])(
		"$what typed before leaving the page comes back, and is refused",
		async ({ offset, field, typed, latest }) => {
			const { page } = anouk;
			const number = await scheduled(offset);
			await anouk.go(`/orders/${number}/edit`);
			const before = await field(page).inputValue();
			await field(page).fill(typed);
			await follow(page, `/orders/${number}`);
			await pieterSaves(number, "Saved meanwhile");

			await page.goBack();
			await page.waitForURL((url) => url.pathname === `/orders/${number}/edit`);
			await expect.poll(() => field(page).inputValue()).toBe(typed);
			await save(page).click();
			await refusal(page).waitFor();
			expect(await field(page).inputValue()).toBe(typed);
			expect(await stored(number)).toBe("Saved meanwhile");

			// The history entry held what was typed: loading the latest version drops it.
			await page
				.locator("form")
				.filter({ has: save(page) })
				.getByRole("button", { name: "Reload" })
				.click();
			// The form that was refused is gone, not only filled with the lines read again.
			await refusal(page).waitFor({ state: "detached" });
			await expect.poll(() => field(page).inputValue()).toBe(latest ?? before);
			await save(page).click();
			await page.waitForURL((url) => url.pathname === `/orders/${number}`);
		},
	);

	/**
	 * Holds the answers to `page`'s saves until `release()`, so the page can be left meanwhile;
	 * `arrived` once a save was sent.
	 */
	async function holdSaves(page: Page) {
		const arrived = Promise.withResolvers<void>();
		const held = Promise.withResolvers<void>();
		await page.route(/(create|update)Order/, async (route) => {
			arrived.resolve();
			const answer = await route.fetch();
			await held.promise;
			// The page may have dropped the request when it was left.
			await route.fulfill({ response: answer }).catch(() => {});
		});
		return {
			arrived: arrived.promise,
			async release() {
				held.resolve();
				await page.unrouteAll({ behavior: "wait" });
				await quiet(page);
			},
		};
	}

	test("a line typed on an old version stays refused after leaving during its save", async () => {
		const { page } = anouk;
		const number = await scheduled(6);
		await anouk.go(`/orders/${number}/edit`);
		const first = Number(await quantity(page).inputValue());
		const [mine, theirs] = [String(first + 1), String(first + 2)];
		await quantity(page).fill(mine);

		await pieter.go(`/orders/${number}/edit`);
		await quantity(pieter.page).fill(theirs);
		await save(pieter.page).click();
		await pieter.page.waitForURL((url) => url.pathname === `/orders/${number}`);
		await quiet(pieter.page);

		const saves = await holdSaves(page);
		await save(page).click();
		await saves.arrived;
		await page.getByRole("link", { name: "Cancel" }).click();
		await page.waitForURL((url) => url.pathname === `/orders/${number}`);
		await saves.release();

		await page.goBack();
		await page.waitForURL((url) => url.pathname === `/orders/${number}/edit`);
		await expect.poll(() => quantity(page).inputValue()).toBe(mine);
		await save(page).click();
		await refusal(page).waitFor();
		await pieter.go(`/orders/${number}/edit`);
		expect(await quantity(pieter.page).inputValue()).toBe(theirs);
	});

	test("going back after saving shows the order as saved, to change again", async () => {
		const { page } = anouk;
		const number = await scheduled(7);
		await anouk.go(`/orders/${number}`);
		await follow(page, `/orders/${number}/edit`);
		const next = String(Number(await quantity(page).inputValue()) + 1);
		await quantity(page).fill(next);
		await saveDescription(page, number, "Saved once");

		await page.goBack();
		await page.waitForURL((url) => url.pathname === `/orders/${number}/edit`);
		await expect.poll(() => description(page).inputValue()).toBe("Saved once");
		expect(await quantity(page).inputValue()).toBe(next);
		await saveDescription(page, number, "Saved twice");
		expect(await stored(number)).toBe("Saved twice");

		// Also once the order's page was loaded afresh in between.
		await page.reload();
		await quiet(page);
		await page.goBack();
		await page.waitForURL((url) => url.pathname === `/orders/${number}/edit`);
		await expect.poll(() => description(page).inputValue()).toBe("Saved twice");
		await saveDescription(page, number, "Saved three times");
		expect(await stored(number)).toBe("Saved three times");
	});

	/** Opens the form of a new order and types a line in it (and `text`, without which it's refused). */
	async function newOrder(page: Page, text: string) {
		await anouk.go("/orders");
		await follow(page, "/orders/new");
		await page.getByLabel("Customer", { exact: true }).selectOption({ index: 1 });
		await description(page).fill(text);
		await page.getByRole("button", { name: "Add material" }).click();
		await page.getByLabel("Material").selectOption({ index: 1 });
		await quantity(page).fill("7");
	}
	const create = (page: Page) => page.getByRole("button", { name: "Create order" });
	const back = async (page: Page) => {
		await page.goBack();
		await page.waitForURL((url) => url.pathname === "/orders/new");
		await quiet(page);
	};

	test("a new order that's refused after leaving its form comes back, lines and all", async () => {
		const { page } = anouk;
		await newOrder(page, "");
		const saves = await holdSaves(page);
		await create(page).click();
		await saves.arrived;
		await page.getByRole("link", { name: "Cancel" }).click();
		await page.waitForURL((url) => url.pathname === "/orders");
		await saves.release();

		await back(page);
		await expect.poll(() => quantity(page).inputValue()).toBe("7");
		await description(page).fill("Created after all");
		await create(page).click();
		await page.waitForURL(/\/orders\/ORD-/);
	});

	/** Loads the page afresh, as the user would. */
	const reload = async (page: Page) => {
		await page.reload();
		await quiet(page);
	};
	const withDescription = (text: string) =>
		value<number>(`select count(*) from "order" where description = ?`, [text]);

	/** Goes back to the form at `path`, past what a late redirect added after it. */
	const backTo = async (page: Page, path: string) => {
		await expect
			.poll(async () => {
				if (new URL(page.url()).pathname !== path) await page.goBack();
				await quiet(page);
				// On a slow machine the redirect comes after the address changed back, before the form.
				const form = await description(page).count();
				return form ? new URL(page.url()).pathname : undefined;
			})
			.toBe(path);
	};

	test("a new order opened again while it was being sent is gone once it was created", async () => {
		const { page } = anouk;
		await newOrder(page, "Created while away");
		const saves = await holdSaves(page);
		await create(page).click();
		await saves.arrived;
		const leave = async () => {
			await page.getByRole("link", { name: "Cancel" }).click();
			await create(page).waitFor({ state: "detached" });
		};
		await leave();
		await back(page);
		await expect.poll(() => quantity(page).inputValue()).toBe("7");
		expect(await description(page).inputValue()).toBe("Created while away");
		await leave();
		await saves.release();

		await backTo(page, "/orders/new");
		expect(await description(page).inputValue()).toBe("");
		expect(await quantity(page).count()).toBe(0);
	});

	test("a new order comes back after a reload, unless it was being sent", async () => {
		const { page } = anouk;
		// Refused, for want of a description.
		await newOrder(page, "");
		await create(page).click();
		await page.getByRole("alert").first().waitFor();
		await quiet(page);
		await reload(page);
		await expect.poll(() => quantity(page).inputValue()).toBe("7");
		// Not sent since it was changed.
		await description(page).fill("Sent once");
		await reload(page);
		await expect.poll(() => description(page).inputValue()).toBe("Sent once");
		expect(await quantity(page).inputValue()).toBe("7");

		// Sent, but it never got there.
		await page.route(/createOrder/, (route) => route.abort());
		await anouk.expectingErrors(async () => {
			await create(page).click();
			await quiet(page);
			await expect.poll(() => create(page).isEnabled()).toBe(true);
		});
		await page.unrouteAll({ behavior: "wait" });
		await reload(page);
		await expect.poll(() => description(page).inputValue()).toBe("Sent once");

		// The server has it, but its answer never arrives.
		const saves = await holdSaves(page);
		await create(page).click();
		await saves.arrived;
		await expect.poll(() => withDescription("Sent once")).toBe(1);
		await reload(page);
		await saves.release();
		expect(await description(page).inputValue()).toBe("");
		expect(await quantity(page).count()).toBe(0);
	});

	test("an answer still counts when the page seemed to unload, but stayed", async () => {
		const { page } = anouk;
		/** Sends the new order, and has the page think it's left while the answer is held. */
		const createAndStay = async () => {
			const saves = await holdSaves(page);
			await create(page).click();
			await saves.arrived;
			await page.evaluate(() => window.dispatchEvent(new Event("beforeunload")));
			await saves.release();
		};
		// Refused, for want of a description.
		await newOrder(page, "");
		await createAndStay();
		await page.getByRole("alert").first().waitFor();
		await reload(page);
		await expect.poll(() => quantity(page).inputValue()).toBe("7");

		await description(page).fill("Created and stayed");
		await createAndStay();
		await page.waitForURL(/\/orders\/ORD-/);
		await quiet(page);
		await backTo(page, "/orders/new");
		expect(await description(page).inputValue()).toBe("");
		expect(await quantity(page).count()).toBe(0);
	});

	test("what's typed after sending comes back, though what was sent is saved", async () => {
		const { page } = anouk;
		const number = await scheduled(8);
		const formPath = `/orders/${number}/edit`;
		await anouk.go(`/orders/${number}`);
		await follow(page, formPath);
		const first = Number(await quantity(page).inputValue());
		const [sent, newer] = [String(first + 1), String(first + 2)];
		await quantity(page).fill(sent);
		const saves = await holdSaves(page);
		await save(page).click();
		await saves.arrived;
		const leave = async () => {
			await page.getByRole("link", { name: "Cancel" }).click();
			await save(page).waitFor({ state: "detached" });
		};
		await leave();
		await page.goBack();
		await page.waitForURL((url) => url.pathname === formPath);
		await expect.poll(() => quantity(page).inputValue()).toBe(sent);
		await quantity(page).fill(newer);
		await leave();
		await saves.release();

		await backTo(page, formPath);
		await expect.poll(() => quantity(page).inputValue()).toBe(newer);
		// Typed on the version before the save, so it's refused rather than written over it.
		await save(page).click();
		await refusal(page).waitFor();
		expect(await quantity(page).inputValue()).toBe(newer);
	});

	test("going back after creating an order doesn't offer it again, also after a reload", async () => {
		const { page } = anouk;
		await newOrder(page, "Created once");
		await create(page).click();
		await page.waitForURL(/\/orders\/ORD-/);
		await quiet(page);
		await page.reload();
		await quiet(page);
		await back(page);
		expect(await description(page).inputValue()).toBe("");
		expect(await quantity(page).count()).toBe(0);
	});

	test("a form opened again shows the lines as they are now, not as an earlier visit read them", async () => {
		const { page } = anouk;
		const number = await scheduled(5);
		await anouk.go(`/orders/${number}/edit`);
		const changed = String(Number(await quantity(page).inputValue()) + 1);
		await follow(page, `/orders/${number}`);

		await pieter.go(`/orders/${number}/edit`);
		await quantity(pieter.page).fill(changed);
		await save(pieter.page).click();
		await pieter.page.waitForURL((url) => url.pathname === `/orders/${number}`);
		await quiet(pieter.page);

		await follow(page, `/orders/${number}/edit`);
		// The first it shows: saving that puts back nothing.
		expect(await quantity(page).inputValue()).toBe(changed);
		await saveDescription(page, number, "On Pieter's lines");
		await anouk.go(`/orders/${number}/edit`);
		expect(await quantity(page).inputValue()).toBe(changed);
	});
});

describe("going from record to record", () => {
	test("opens no live query's stream after the shell's, and asks nothing else", async () => {
		const { page } = anouk;
		const walk = await rows<{ number: string; serial: string }>(
			`select o.number, e.serial_number as serial from "order" o
			 join order_unit u on u.order_id = o.id join equipment e on e.id = u.equipment_id
			 where o.organization_id = ? group by o.id order by o.id limit 4`,
			[north.id],
		);
		expect(walk).toHaveLength(4);
		/** The live queries' streams the tab asked for, by remote function. */
		const streams: string[] = [];
		/** The catch-ups it asked for (`getRecordChangedAt`, a batch): how many records each. */
		const catchUps: number[] = [];
		const asked = (request: Request) => {
			const name = new URL(request.url()).pathname.split("/").at(-1)!;
			if (request.headers().accept?.includes("text/event-stream")) streams.push(name);
			if (name === "getRecordChangedAt") {
				catchUps.push((request.postDataJSON() as { payloads: unknown[] }).payloads.length);
			}
		};
		page.on("request", asked);
		try {
			await anouk.go(`/orders/${walk[0].number}`);
			expect(streams.sort()).toEqual(["watchShell", "watchTenantChanges"]);
			// One, for the records read before the feed was watching (the page's parts that say when
			// they read: the checklists' and the contracts' cards). It's asked once the feed answers,
			// which on a busy machine came after go() (which waits for hydration), and was counted as
			// the walk's.
			await expect.poll(() => catchUps.length).toBe(1);
			await quiet(page);
			streams.length = 0;
			catchUps.length = 0;
			// (Not to the page it's on: a link to it refreshes everything, the shell's streams too.)
			for (const [i, { number, serial }] of walk.entries()) {
				if (i) await follow(page, `/orders/${number}`);
				await follow(page, `/equipment/${serial}`);
			}
			await follow(page, `/orders/${walk[0].number}`);
			await follow(page, `/equipment/${walk[0].serial}`);
			expect(streams).toEqual([]);
			expect(catchUps).toEqual([]);
		} finally {
			page.off("request", asked);
		}

		// It still hears of the record it shows.
		await pieter.go(`/equipment/${walk[0].serial}/edit`);
		await quiet(pieter.page);
		await pieter.page.getByLabel("Model").fill("Changed while Anouk had it open");
		await pieter.page.getByRole("button", { name: "Save equipment" }).click();
		await pieter.page.waitForURL((url) => url.pathname === `/equipment/${walk[0].serial}`);
		await notice(page).waitFor();
		expect(await notice(page).innerText()).toContain(`Changed by ${userNames.planner}`);
	});
});
