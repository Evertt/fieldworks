/**
 * The engineers' pages: the list, an engineer's page, the form (adding, the Active box, a refused
 * edit), linking an account, the bulk and row actions, South's list and the edit form with a North
 * engineer's id refused. What the engineers' remote functions answer (the open orders, refusing to
 * delete one with orders, unique email addresses per tenant, the accounts offered, another
 * tenant's ids) is `engineers/server/engineers.spec.ts`'s.
 */
import { describe, expect, test } from "vite-plus/test";

import {
	afresh,
	countIn,
	organizations,
	quiet,
	rows,
	useApp,
	userNames,
	users,
	value,
} from "./app.ts";

const { north, south } = organizations;
const app = useApp();

interface Engineer {
	id: number;
	organization_id: string;
	name: string;
	email: string;
	active: number;
	hourly_rate: number;
	user_id: string | null;
}

const engineer = async (id: number) =>
	(await rows<Engineer>(`select * from engineer where id = ?`, [id]))[0];
/** An engineer as stored, to check that a refused request changed nothing. */
const snapshot = (id: number) => rows(`select * from engineer where id = ?`, [id]);
const openStatuses = `('quote', 'scheduled', 'in_progress')`;
/** The engineer of an organization with the most open orders. */
const busiest = async (organizationId: string) =>
	(
		await rows<{ id: number; name: string; open: number }>(
			`select e.id, e.name, count(*) as open from engineer e join "order" o on o.engineer_id = e.id
			 where e.organization_id = ? and o.status in ${openStatuses}
			 group by e.id order by open desc, e.id limit 1`,
			[organizationId],
		)
	)[0];

const takenEmail = "Another engineer already uses this email address";

/** The names in the table, in order. */
const names = () => app.page.locator("tbody td a").allInnerTexts();
const active = () => app.page.getByRole("checkbox", { name: "Active" });

/** Fills in the engineer form. */
async function fill(fields: { name: string; email: string; region?: string }) {
	const { page } = app;
	await page.getByLabel("Name").fill(fields.name);
	await page.getByLabel("Email").fill(fields.email);
	await page.getByLabel("Phone", { exact: true }).fill("+31 20 123 4567");
	await page.getByLabel("Specialty").selectOption("hvac");
	await page.getByLabel("Region").selectOption(fields.region ?? "West");
	await page.getByLabel("Hourly rate").fill("72.50");
	await page.getByLabel("Hired").fill("2024-03-01");
}

/** Submits the form, expecting to land on the engineer's page, and returns their id. */
async function save(button: string) {
	const { page } = app;
	await page.getByRole("button", { name: button }).click();
	await page.waitForURL(/\/engineers\/\d+$/);
	await quiet(page);
	return Number(app.path().split("/").pop());
}

/** The engineer created in North, who has no orders (so could be deleted). */
let created: number;
/** North's engineer with the most open orders. */
let busy: Awaited<ReturnType<typeof busiest>>;

describe("in North", () => {
	test("the list shows North's engineers by name", async () => {
		await app.go("/engineers");
		const total = await countIn("engineer", north.id);
		expect(await app.rowCount()).toBe(total);
		const shown = await names();
		expect(shown).toHaveLength(Math.min(50, total));
		expect(shown).toEqual(shown.toSorted((a, b) => a.localeCompare(b)));
	});

	// How words are matched is `search-filter.spec.ts`'s; this is the box on the page.
	test("a word of an engineer's name and their region find them", async () => {
		const { page } = app;
		const engineers = await rows<{ name: string; email: string; region: string }>(
			`select name, email, region from engineer where organization_id = ?`,
			[north.id],
		);
		// What the search reads of an engineer (in English, the regions are as stored).
		const finds = (words: string[]) =>
			engineers.filter((row) =>
				words.every((word) =>
					[row.name, row.email, row.region].join("\n").toLowerCase().includes(word.toLowerCase()),
				),
			);
		const [{ name, region }] = engineers;
		const first = name.split(" ")[0];
		const expected = finds([first, region]);

		await page.getByLabel("Search engineers…").fill(`${first} ${region}`);
		await expect.poll(() => app.rowCount()).toBe(expected.length);
		expect((await names()).toSorted()).toEqual(expected.map((row) => row.name).toSorted());
		await page.getByLabel("Search engineers…").fill("");
		await expect.poll(() => app.rowCount()).toBe(engineers.length);
	});

	test("unknown ids and South's engineers are a 404", async () => {
		const southId = await value<number>(`select min(id) from engineer where organization_id = ?`, [
			south.id,
		]);
		for (const key of ["99999", "abc", String(southId), `${southId}/edit`]) {
			expect((await app.go(`/engineers/${key}`))?.status(), key).toBe(404);
		}
	});

	test("an engineer's page shows their open orders and recent work", async () => {
		const { page } = app;
		busy = await busiest(north.id);
		const { id, name } = busy;
		const { email } = await engineer(id);
		await app.go(`/engineers/${id}`);
		expect(await page.locator("h1").innerText()).toBe(name);

		const card = (title: string) =>
			page.locator('[data-slot="card"]').filter({
				has: page.locator('[data-slot="card-title"]', { hasText: new RegExp(`^${title}$`) }),
			});
		const completed = Number(
			await value(
				`select count(*) from "order" where engineer_id = ? and completed_at is not null`,
				[id],
			),
		);
		expect(await card("Open orders").locator("tbody tr").count()).toBe(busy.open);
		expect(await card("Open orders").locator('a[href^="/orders/"]').first().innerText()).toMatch(
			/^ORD-/,
		);
		expect(await card("Recent work").locator("tbody tr").count()).toBe(Math.min(10, completed));
		expect(await page.locator('[data-slot="card-header"]').first().innerText()).toContain(
			String(busy.open),
		);
		expect(await page.getByRole("link", { name: email }).getAttribute("href")).toBe(
			`mailto:${email}`,
		);
	});

	test("adding an engineer validates the form first", async () => {
		const { page } = app;
		const before = await countIn("engineer", north.id);
		const existing = await engineer(busy.id);
		await app.go("/engineers/new");
		expect(await active().isChecked()).toBe(true);
		await app.submit(page.getByRole("button", { name: "Add engineer" }));
		expect(await app.issues()).not.toEqual([]);

		// Email addresses are unique per organization, ignoring case (and per tenant:
		// `engineers.spec.ts`); the server's refusal shows on its field.
		await fill({ name: "Test Engineer", email: existing.email.toUpperCase() });
		await app.submit(page.getByRole("button", { name: "Add engineer" }));
		expect(await app.issues()).toEqual([takenEmail]);
		expect(app.path()).toBe("/engineers/new");
		expect(await countIn("engineer", north.id)).toBe(before);
	});

	test("a new engineer is stored as entered", async () => {
		const { page } = app;
		const last = await value<number>(`select max(id) from engineer`);
		await page.getByLabel("Email").fill("test-engineer@fieldservice.example");
		created = await save("Add engineer");
		expect(created).toBeGreaterThan(last);
		await app.toast("Engineer added");
		const [row] = await rows(
			`select organization_id, name, email, specialty, region, hourly_rate, active,
			 hired_at as hired from engineer where id = ?`,
			[created],
		);
		expect({ ...row }).toEqual({
			organization_id: north.id,
			name: "Test Engineer",
			email: "test-engineer@fieldservice.example",
			specialty: "hvac",
			region: "West",
			hourly_rate: 7250,
			active: 1,
			hired: "2024-03-01",
		});
	});

	// Ticked again, the box makes them active: the refused edit below saves that. What the box
	// sends is `engineer-schema.spec.ts`'s ("an unchecked active box means inactive").
	test("unticking the Active box makes the engineer inactive, and an edit that doesn't touch it keeps them so", async () => {
		/** Edits the engineer created above, ticking or unticking the box if `toggle`; their `active`. */
		const edit = async (toggle: boolean) => {
			await app.go(`/engineers/${created}/edit`);
			if (toggle) await active().click();
			await save("Save engineer");
			return (await engineer(created)).active;
		};
		expect(await edit(true)).toBe(0);
		await app.toast("Engineer saved");
		// The redirect shows the cached engineer first and refreshes it right after.
		await expect.poll(() => app.page.locator("main").innerText()).toContain("Inactive");
		expect(await edit(false)).toBe(0);
	});

	test("a refused edit keeps the box as the user left it", async () => {
		const { page } = app;
		const taken = await engineer(busy.id);
		await app.go(`/engineers/${created}/edit`);
		expect(await active().isChecked()).toBe(false);
		await active().click();
		await page.getByLabel("Email").fill(taken.email);
		await app.submit(page.getByRole("button", { name: "Save engineer" }));
		expect(await app.issues()).toEqual([takenEmail]);
		expect(await active().isChecked()).toBe(true);
		expect((await engineer(created)).active).toBe(0);

		await page.getByLabel("Email").fill("test-engineer@fieldservice.example");
		await page.getByLabel("Hourly rate").fill("80");
		expect(await save("Save engineer")).toBe(created);
		expect(await engineer(created)).toMatchObject({ active: 1, hourly_rate: 8000 });
	});

	test("an owner links an engineer to a member's account for the portal, and unlinks it", async () => {
		const { page } = app;
		const userId = (email: string) => value<string>(`select id from user where email = ?`, [email]);
		const account = () => page.getByLabel("User account");
		await app.go(`/engineers/${created}/edit`);
		expect(await account().inputValue()).toBe("");
		// Eli is already another engineer's account.
		const options = await account().locator("option").allInnerTexts();
		expect(options.some((option) => option.includes(userNames.planner))).toBe(true);
		expect(options.some((option) => option.includes(userNames.engineer))).toBe(false);

		await account().selectOption(await userId(users.planner));
		await page.getByRole("button", { name: "Save account" }).click();
		await app.toast("Account saved");
		expect((await engineer(created)).user_id).toBe(await userId(users.planner));
		await page.getByText(`Signs in as ${userNames.planner}`).waitFor();

		// Which accounts another engineer is then offered is `engineers.spec.ts`'s.
		await account().selectOption("");
		await page.getByRole("button", { name: "Save account" }).click();
		await app.toast("Account saved");
		expect((await engineer(created)).user_id).toBeNull();
	});

	test("Undo puts the deleted engineer back in the list", async () => {
		const { page } = app;
		await app.go(`/engineers/${created}`);
		await page.getByRole("button", { name: "Delete", exact: true }).click();
		await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
		await page.waitForURL((url) => url.pathname === "/engineers");
		const row = page.locator("tbody tr", { hasText: "Test Engineer" });
		expect(await row.count()).toBe(0);
		await page
			.locator("[data-sonner-toast]")
			.filter({ hasText: "Test Engineer" })
			.getByRole("button", { name: "Undo" })
			.click();
		await row.waitFor();
	});

	test("selected engineers are deactivated and activated together, and it's logged", async () => {
		const { page } = app;
		const picked = await rows<{ id: number; name: string }>(
			`select id, name from engineer where organization_id = ? and active = 1
			 order by id desc limit 2`,
			[north.id],
		);
		const bar = page.getByRole("region", { name: "Actions on the selected rows" });
		const select = async () => {
			for (const { name } of picked) {
				await page.locator("tbody tr", { hasText: name }).getByRole("checkbox").click();
			}
			await bar.getByText("2 selected").waitFor();
		};
		const activeOf = async () =>
			Promise.all(picked.map(async ({ id }) => (await engineer(id)).active));

		await app.go(afresh("/engineers"));
		await select();
		// They're all active: activating would do nothing.
		await expect
			.poll(() =>
				bar.getByRole("button", { name: "Activate", exact: true }).getAttribute("aria-disabled"),
			)
			.toBe("true");
		await bar.getByRole("button", { name: "Deactivate", exact: true }).click();
		await app.toast("2 updated");
		expect(await activeOf()).toEqual([0, 0]);
		for (const { id } of picked) {
			const [logged] = await rows<{ action: string; changes: string }>(
				`select action, changes from activity where organization_id = ? and subject_type = 'engineer'
				 and subject_id = ? order by id desc limit 1`,
				[north.id, String(id)],
			);
			expect(logged.action).toBe("updated");
			expect(JSON.parse(logged.changes)).toEqual({ active: [true, false] });
		}
		await expect.poll(() => bar.count()).toBe(0);

		await select();
		await bar.getByRole("button", { name: "Activate", exact: true }).click();
		// (The first toast may still show.)
		await expect.poll(() => bar.count()).toBe(0);
		expect(await activeOf()).toEqual([1, 1]);
	});

	test("an engineer is deactivated from their row's menu, which then offers to activate them", async () => {
		const { page } = app;
		const [picked] = await rows<{ id: number; name: string }>(
			`select id, name from engineer where organization_id = ? and active = 1
			 order by id desc limit 1`,
			[north.id],
		);
		const menu = async () => {
			await page.getByRole("button", { name: `Actions for ${picked.name}` }).click();
			return page.getByRole("menu");
		};

		await app.go(afresh("/engineers"));
		let items = await menu();
		// Active already: activating would do nothing.
		await items.getByRole("menuitem", { name: "Deactivate", exact: true }).waitFor();
		expect(await items.getByRole("menuitem", { name: "Activate", exact: true }).count()).toBe(0);
		await items.getByRole("menuitem", { name: "Deactivate", exact: true }).click();
		await app.toast(`${picked.name} updated`);
		expect((await engineer(picked.id)).active).toBe(0);
		const [logged] = await rows<{ action: string; changes: string }>(
			`select action, changes from activity where organization_id = ? and subject_type = 'engineer'
			 and subject_id = ? order by id desc limit 1`,
			[north.id, String(picked.id)],
		);
		expect(logged.action).toBe("updated");
		expect(JSON.parse(logged.changes)).toEqual({ active: [true, false] });

		items = await menu();
		await items.getByRole("menuitem", { name: "Activate", exact: true }).click();
		await app.toast(`${picked.name} updated`);
		expect((await engineer(picked.id)).active).toBe(1);
	});
});

describe("in South", () => {
	let own: Engineer;

	// Another tenant's engineers are a 404 in North's test above, the other way round.
	test("switching organization shows South's engineers", async () => {
		await app.switchOrganization(south.name);
		await app.go("/engineers");
		const total = await countIn("engineer", south.id);
		expect(await app.rowCount()).toBe(total);
		expect(await names()).toHaveLength(Math.min(10, total));
	});

	test("saving with the id of a North engineer is refused", async () => {
		const { page } = app;
		const id = await value<number>(`select min(id) from engineer where organization_id = ?`, [
			south.id,
		]);
		own = await engineer(id);
		const [victimBefore, ownBefore] = [await snapshot(busy.id), await snapshot(own.id)];

		await app.go(`/engineers/${own.id}/edit`);
		await page.getByLabel("Hourly rate").fill("1");
		await page.getByLabel("Email").fill("tampered@fieldservice.example");
		const result = await app.expectingErrors(async () => {
			await page.evaluate((id) => {
				document.querySelector<HTMLInputElement>('form input[type="hidden"][name^="id"]')!.value =
					String(id);
			}, busy.id);
			return app.submit(page.getByRole("button", { name: "Save engineer" }));
		});
		expect(result).toMatch(/"status":404/);
		expect(app.path()).toBe(`/engineers/${own.id}/edit`);
		expect(await snapshot(busy.id)).toEqual(victimBefore);
		expect(await snapshot(own.id)).toEqual(ownBefore);
	});
});
