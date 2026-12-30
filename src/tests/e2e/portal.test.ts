import { describe, expect, test } from "vite-plus/test";

import { formatTimeSlot } from "#lib/i18n/format.ts";

import {
	baseURL,
	fitsWidth,
	hydrated,
	isRemote,
	mobileViewport,
	organizations,
	rows,
	useApp,
	users,
	value,
} from "./app.ts";
import { openFieldMenu, sign, signedInPage } from "./portal-helpers.ts";

const { north } = organizations;
const app = useApp({ user: users.engineer, viewport: mobileViewport });

interface Order {
	id: number;
	number: string;
	status: string;
	labor_hours: number;
	completed_at: number | null;
}

/** The engineer record the field engineer's account is linked to. */
const me = async () =>
	(
		await rows<{ id: number; name: string; user_id: string }>(
			`select e.id, e.name, e.user_id from engineer e join user u on u.id = e.user_id
			 where u.email = ? and e.organization_id = ?`,
			[users.engineer, north.id],
		)
	)[0];
const orderByNumber = async (number: string) =>
	(
		await rows<Order>(
			`select id, number, status, labor_hours, completed_at from "order"
			 where number = ? and organization_id = ?`,
			[number, north.id],
		)
	)[0];
/** An order as stored, with its lines, notes and sign-off, to check that nothing changed. */
const snapshot = (id: number) =>
	rows(
		`select o.*,
			(select group_concat(material_id || 'x' || quantity) from order_line where order_id = o.id) as lines,
			(select count(*) from order_note where order_id = o.id) as notes,
			(select count(*) from order_signoff where order_id = o.id) as signoffs
		 from "order" o where id = ?`,
		[id],
	);
const movements = (number: string) =>
	rows<{ material_id: number; quantity: number; kind: string }>(
		`select material_id, quantity, kind from stock_movement
		 where order_number = ? and organization_id = ? order by id`,
		[number, north.id],
	);

/** The site an order's work is at: its first unit's, or its customer's only one. */
const siteOfOrder = (id: number) =>
	rows<{
		name: string;
		address: string;
		postal_code: string;
		city: string;
		slot_start: string | null;
		slot_end: string | null;
		access_notes: string | null;
	}>(
		`select s.name, s.address, s.postal_code, s.city, s.slot_start, s.slot_end, s.access_notes
		 from "order" o left join order_unit u on u.order_id = o.id and u.position = 0
		 left join equipment e on e.id = u.equipment_id
		 join customer_site s on s.id = coalesce(e.site_id,
			(select min(id) from customer_site where customer_id = o.customer_id
			 group by customer_id having count(*) = 1))
		 where o.id = ?`,
		[id],
	);

/** The order numbers on the cards in a section of the list. */
const cardsIn = (section: string) =>
	app.page
		.getByRole("region", { name: section, exact: true })
		.locator("[data-order]")
		.evaluateAll((cards) => cards.map((card) => card.getAttribute("data-order")!));

describe("the engineer portal", () => {
	let job: Order;

	test("signing in lands on their own open work, by day, and what they completed", async () => {
		const { page } = app;
		expect(app.path()).toBe("/my");
		const engineer = await me();
		const menu = await openFieldMenu(page);
		expect(await menu.innerText()).toContain(engineer.name);
		await page.keyboard.press("Escape");
		await menu.waitFor({ state: "detached" });

		const open = await rows<{ number: string }>(
			`select number from "order" where engineer_id = ? and organization_id = ?
			 and status in ('scheduled', 'in_progress') order by scheduled_for`,
			[engineer.id, north.id],
		);
		const sections = await page
			.locator("section")
			.evaluateAll((elements) => elements.map((element) => element.getAttribute("aria-label")!));
		expect(sections[0]).toBe("Today");
		expect(sections).toContain("Tomorrow");
		const shown = [];
		for (const section of sections.filter((s) => s !== "Recently completed")) {
			shown.push(...(await cardsIn(section)));
		}
		expect(shown.toSorted()).toEqual(open.map((o) => o.number).toSorted());
		expect((await cardsIn("Today")).length).toBeGreaterThanOrEqual(2);

		const done = await rows<{ number: string }>(
			`select number from "order" where engineer_id = ? and organization_id = ?
			 and status in ('completed', 'invoiced') order by completed_at desc limit 10`,
			[engineer.id, north.id],
		);
		expect(await cardsIn("Recently completed")).toEqual(done.map((o) => o.number));

		// Fits a phone's screen.
		expect(await fitsWidth(page)).toBe(true);
	});

	test("an order shows what's needed on site, with a tap-to-call link", async () => {
		const { page } = app;
		const [first] = await rows<Order>(
			`select id, number, status, labor_hours, completed_at from "order"
			 where engineer_id = ? and status = 'scheduled' order by scheduled_for limit 1`,
			[(await me()).id],
		);
		job = first;
		// A known order total with no entries, to exercise the first visit preview.
		await rows('update "order" set labor_hours = 41.5 where id = ?', [job.id]);
		await page.locator(`a[data-order="${job.number}"]`).first().click();
		await page.waitForURL((url) => url.pathname === `/my/${job.number}`);
		await page.getByRole("button", { name: "Start job" }).waitFor();

		const [details] = await rows<Record<string, string>>(
			`select c.name, c.contact_name, c.phone, c.city, o.description, e.serial_number
			 from "order" o join customer c on c.id = o.customer_id
			 left join order_unit u on u.order_id = o.id and u.position = 0
			 left join equipment e on e.id = u.equipment_id where o.id = ?`,
			[job.id],
		);
		const text = await page.locator("main").innerText();
		for (const field of ["name", "contact_name", "phone", "city", "description"]) {
			expect(text, field).toContain(details[field]);
		}
		if (details.serial_number) expect(text).toContain(details.serial_number);
		// The site it's at, and what to know before going there.
		const [at] = await siteOfOrder(job.id);
		expect(at).toBeDefined();
		const site = await page.locator("[data-site]").innerText();
		expect(site).toContain(at.name);
		expect(site).toContain(at.address);
		expect(site).toContain(`${at.postal_code} ${at.city}`);
		expect(site).toContain(
			at.slot_start && at.slot_end
				? formatTimeSlot(at.slot_start, at.slot_end, "en")
				: "No preference",
		);
		if (at.access_notes) expect(site).toContain(at.access_notes);
		expect(await page.getByRole("link", { name: "Call" }).getAttribute("href")).toBe(
			`tel:${details.phone}`,
		);
		// Not started yet: no hours, materials or sign-off.
		expect(await page.getByRole("button", { name: "Complete job" }).count()).toBe(0);
	});

	test("on my way tells the customer: the order is then on the way, and still to be started", async () => {
		const { page } = app;
		const before = await movements(job.number);
		await page.getByRole("button", { name: "On my way" }).click();
		await app.toast("The customer knows you're on the way");
		expect((await orderByNumber(job.number)).status).toBe("on_the_way");
		expect(
			await value(
				`select count(*) from activity where subject_type = 'order' and subject_id = ? and action = 'departed'`,
				[String(job.id)],
			),
		).toBe(1);
		// Its stock stays held, as while it was scheduled.
		expect(await movements(job.number)).toEqual(before);
		await page.getByText("On the way", { exact: true }).first().waitFor();
		await page.getByRole("button", { name: "On my way" }).waitFor({ state: "detached" });
		await page.getByRole("button", { name: "Start job" }).waitFor();
	});

	test("starting the job puts it in progress, without moving stock", async () => {
		const { page } = app;
		const before = await movements(job.number);
		await page.getByRole("button", { name: "Start job" }).click();
		await app.toast("Job started");
		expect((await orderByNumber(job.number)).status).toBe("in_progress");
		expect(await movements(job.number)).toEqual(before);
		await page.getByRole("button", { name: "Complete job" }).waitFor();
		// With its forms for the job in progress, it still fits a phone's screen.
		expect(await fitsWidth(page)).toBe(true);
	});

	test("a short visit cannot silently replace the hours on the order", async () => {
		const { page } = app;
		await page.getByText("Order labour", { exact: true }).waitFor();
		await page.getByRole("button", { name: "Register time" }).click();
		const dialog = page.getByRole("dialog");
		await dialog.getByLabel("Start").fill("08:00");
		await dialog.getByLabel("End").fill("08:02");
		const preview = dialog.locator("[data-time-preview]");
		expect(await preview.innerText()).toContain("41 hrs 30 mins → 2 mins");
		expect(
			await dialog.getByRole("button", { name: "Replace 41 hrs 30 mins with 2 mins" }).isEnabled(),
		).toBe(true);
		await dialog.getByRole("button", { name: "Cancel" }).click();
		await dialog.waitFor({ state: "hidden" });
		expect((await orderByNumber(job.number)).labor_hours).toBe(41.5);
		expect(await value("select count(*) from order_time where order_id = ?", [job.id])).toBe(0);
	});

	test("registering time adds it to the order's hours", async () => {
		const { page } = app;
		await page.getByRole("button", { name: "Register time" }).click();
		const dialog = page.getByRole("dialog");
		// It starts with when the job was started, just now.
		expect(await dialog.getByLabel("Start").inputValue()).toMatch(/^\d\d:\d\d$/);
		await dialog.getByLabel("Start").fill("08:00");
		await dialog.getByLabel("End").fill("");
		await dialog.getByRole("button", { name: "Save" }).click();
		const endMissing = dialog.getByText("Enter when the work ended");
		await endMissing.waitFor();
		await dialog.getByLabel("End").fill("10:45");
		await endMissing.waitFor({ state: "hidden" });
		expect(await dialog.getByLabel("End").getAttribute("aria-invalid")).not.toBe("true");
		await dialog.getByLabel("Travel there (minutes)").fill("20");
		await dialog.getByLabel("Distance there (km)").fill("14");
		const toggle = dialog.getByRole("switch", { name: "Return trip" });
		expect(await toggle.isChecked()).toBe(false);
		expect(await dialog.getByLabel("Travel back (minutes)").count()).toBe(0);
		await toggle.click();
		expect(await dialog.getByLabel("Travel back (minutes)").inputValue()).toBe("");
		await dialog.getByRole("button", { name: "Same trip back" }).click();
		expect(await dialog.getByLabel("Travel back (minutes)").inputValue()).toBe("20");
		await dialog.getByLabel("Travel back (minutes)").fill("");
		await dialog.getByLabel("Travel there (minutes)").fill("25");
		await dialog.getByLabel("Distance there (km)").fill("18");
		expect(await dialog.getByLabel("Distance back (km)").inputValue()).toBe("18");
		expect(await dialog.getByLabel("Travel back (minutes)").inputValue()).toBe("");
		await toggle.click();
		expect(await dialog.locator("[data-time-preview]").innerText()).toContain("2 hrs 45 mins");
		await dialog.getByRole("button", { name: "Replace 41 hrs 30 mins with 2 hrs 45 mins" }).click();
		await app.toast("Time saved");
		expect(
			await rows(
				"select travel_to_minutes,travel_back_minutes,distance_to,distance_back from order_time where order_id = ?",
				[job.id],
			),
		).toEqual([
			{ travel_to_minutes: 25, travel_back_minutes: 0, distance_to: 18, distance_back: 0 },
		]);
		await page.locator("[data-time-total]").getByText("2 hrs 45 mins").waitFor();
		expect((await orderByNumber(job.number)).labor_hours).toBe(2.75);
	});

	test("a note is kept with the order", async () => {
		const { page } = app;
		const field = page.getByLabel("Add a note");
		await field.fill("Replaced the gasket; check again in spring.");
		// The same bound draft and receipt check as the installed app's local save.
		await page.route(
			(url) => isRemote(url.href, "addNote"),
			async (route) => {
				await field.fill("A new note before the receipt");
				await route.continue();
			},
			{ times: 1 },
		);
		await page.getByRole("button", { name: "Add note" }).click();
		await app.toast("Note added");
		expect(await field.inputValue()).toBe("A new note before the receipt");
		const [note] = await rows<{ text: string; user_id: string; organization_id: string }>(
			`select text, user_id, organization_id from order_note where order_id = ?`,
			[job.id],
		);
		expect(note).toEqual({
			text: "Replaced the gasket; check again in spring.",
			user_id: (await me()).user_id,
			organization_id: north.id,
		});
		await page.getByText("Replaced the gasket").waitFor();
		const guard = page.locator("#complete [data-visit-edit]");
		await guard.getByText(/Unsaved changes/).waitFor();
		expect(await page.locator("#complete canvas").count()).toBe(2);
		expect(await field.inputValue()).toBe("A new note before the receipt");
		await guard.getByRole("button", { name: "Discard changes" }).click();
		await page.getByRole("alertdialog").getByRole("button", { name: "Discard changes" }).click();
		await guard.waitFor({ state: "detached" });
		expect(await field.inputValue()).toBe("");
	});

	// That it needs the engineer's own signature too is `routes/(mobile)/(engineer)/my/portal.spec.ts`'s.
	test("completing with both drawn signatures stores the sign-off", async () => {
		const { page } = app;
		await page.getByLabel("Signed by").fill("Robin Customer");
		await sign(page.getByLabel("Signature", { exact: true }));
		await sign(page.getByLabel("Engineer's signature"));
		const mark = page.locator('[data-signature="customer"] input[type="hidden"]');
		await expect.poll(() => mark.inputValue()).toMatch(/^data:image/);
		await page.getByLabel("Signed by").fill("Robin Customer Jr");
		await expect.poll(() => mark.inputValue()).toBe("");
		await page.getByLabel("Signed by").fill("Robin Customer");
		await sign(page.getByLabel("Signature", { exact: true }));
		expect(await page.locator("[data-confirm-signature]").count()).toBe(0);
		for (const image of await page.locator('[data-signature] input[type="hidden"]').all()) {
			expect(await image.inputValue()).toMatch(/^data:image/);
		}
		// The engineer's name, as it goes on the work order.
		expect(await page.getByLabel("Your name").inputValue()).toBe((await me()).name);
		await page.getByRole("button", { name: "Complete job" }).click();
		await app.toast("Job completed");

		const order = await orderByNumber(job.number);
		expect(order.status).toBe("completed");
		expect(order.completed_at).not.toBeNull();
		const [signoff] = await rows<{
			signer_name: string;
			signature: string;
			engineer_name: string;
			engineer_signature: string;
			user_id: string;
		}>(
			`select signer_name, signature, engineer_name, engineer_signature, user_id
			 from order_signoff where order_id = ?`,
			[job.id],
		);
		expect(signoff.signer_name).toBe("Robin Customer");
		expect(signoff.signature).toMatch(/^data:image\/png;base64,/);
		expect(signoff.engineer_name).toBe((await me()).name);
		expect(signoff.engineer_signature).toMatch(/^data:image\/png;base64,/);
		expect(signoff.user_id).toBe((await me()).user_id);
		await page.getByText("Signed off", { exact: true }).waitFor();
		expect(await page.getByRole("button", { name: "Save hours" }).count()).toBe(0);

		// It's now among the recently completed.
		await app.go("/my");
		expect((await cardsIn("Recently completed"))[0]).toBe(job.number);
	});

	test("the office sees the sign-off on the order, and what they did in its activity log", async () => {
		const name = await value<string>(`select name from user where id = ?`, [(await me()).user_id]);
		const { page: office } = await signedInPage(app, users.admin);
		try {
			await office.goto(`${baseURL}/orders/${job.number}`);
			await hydrated(office);
			const report = office.locator('[data-slot="work-report"]');
			const text = await report.innerText();
			expect(text).toContain("Robin Customer");
			expect(text).toContain("Replaced the gasket");
			expect(
				await report.getByRole("img", { name: "Signature of Robin Customer" }).getAttribute("src"),
			).toMatch(/^data:image\/png;base64,/);

			const log = office
				.locator('[data-card="activity"]')
				.getByRole("list", { name: "Activity log", exact: true });
			await log.waitFor();
			const shown = await log.locator(":scope > li").allInnerTexts();
			expect(shown[0]).toMatch(new RegExp(`^${name} completed order ${job.number}`));
			expect(shown[0]).toMatch(/signed off by:\s*—\s*→\s*Robin Customer/);
			expect(shown[1]).toMatch(new RegExp(`^${name} added a note to order ${job.number}`));
		} finally {
			await office.context().close();
		}
	});

	test("the activity log has what they did, by them", async () => {
		const engineer = await me();
		const name = await value<string>(`select name from user where id = ?`, [engineer.user_id]);
		const entries = await rows<{
			user_id: string;
			user_name: string;
			action: string;
			subject_type: string;
			changes: string | null;
			note: string | null;
		}>(
			`select user_id, user_name, action, subject_type, changes, note from activity
			 where organization_id = ? and ((subject_type = 'order' and subject_id = ?)
			 or (parent_type = 'order' and parent_id = ?)) order by id`,
			[north.id, String(job.id), String(job.id)],
		);
		const theirs = entries.slice(-5);
		for (const entry of theirs) {
			expect(entry).toMatchObject({ user_id: engineer.user_id, user_name: name });
		}
		expect(
			theirs.map((e) => ({
				action: e.action,
				subject_type: e.subject_type,
				changes: e.changes && JSON.parse(e.changes),
				note: e.note,
			})),
		).toEqual([
			{
				action: "departed",
				subject_type: "order",
				changes: { status: ["scheduled", "on_the_way"] },
				note: null,
			},
			{
				action: "work_started",
				subject_type: "order",
				changes: { status: ["on_the_way", "in_progress"] },
				note: null,
			},
			{ action: "created", subject_type: "order_time", changes: null, note: null },
			{
				action: "note_added",
				subject_type: "order",
				changes: null,
				note: "Replaced the gasket; check again in spring.",
			},
			{
				action: "completed",
				subject_type: "order",
				changes: { status: ["in_progress", "completed"], signedBy: [null, "Robin Customer"] },
				note: null,
			},
		]);
	});
});

describe("what a field engineer can't do", () => {
	test("office pages send them to the portal", async () => {
		await app.go("/orders");
		expect(app.path()).toBe("/my");
	});

	describe("another engineer's order is a 404, also by a tampered id", () => {
		/** An order in progress of another North engineer, and one of their own. */
		const orders = async () => {
			const mine = await me();
			const [others] = await rows<Order>(
				`select id, number, status from "order" where organization_id = ? and engineer_id <> ?
				 and status = 'in_progress' order by id limit 1`,
				[north.id, mine.id],
			);
			const [own] = await rows<Order>(
				`select id, number from "order" where engineer_id = ? and status = 'in_progress' limit 1`,
				[mine.id],
			);
			return { others, own };
		};

		test("by its page", async () => {
			const { others } = await orders();
			expect((await app.go(`/my/${others.number}`))?.status()).toBe(404);
		});

		// The other forms, and South's orders, are `routes/(mobile)/(engineer)/my/portal.spec.ts`'s.
		test("by the id in the note form of their own order", async () => {
			const { page } = app;
			const { own, others: victim } = await orders();
			const before = [await snapshot(victim.id), await snapshot(own.id)];
			await app.go(`/my/${own.number}`);
			await page.getByLabel("Add a note").fill("1");
			const result = await app.expectingErrors(async () => {
				await page.getByRole("button", { name: "Add note" }).evaluate((element, id) => {
					element
						.closest("form")!
						.querySelector<HTMLInputElement>('input[type="hidden"][name^="id"]')!.value =
						String(id);
				}, victim.id);
				return app.submit(page.getByRole("button", { name: "Add note" }));
			});
			expect(result).toMatch(/"status":404/);
			expect([await snapshot(victim.id), await snapshot(own.id)]).toEqual(before);
		});
	});

	test("hours on a job not started yet, by a tampered id, are refused with what's in the way", async () => {
		const { page } = app;
		const mine = await me();
		const [own] = await rows<Order>(
			`select id, number from "order" where engineer_id = ? and status = 'in_progress' limit 1`,
			[mine.id],
		);
		const [planned] = await rows<Order>(
			`select id, number from "order" where engineer_id = ? and status = 'scheduled' limit 1`,
			[mine.id],
		);
		expect(planned, "the engineer has a job planned").toBeDefined();
		const before = [await snapshot(planned.id), await snapshot(own.id)];
		await app.go(`/my/${own.number}`);
		await page.getByRole("button", { name: "Register time" }).click();
		const save = page.getByRole("dialog").getByRole("button", { name: "Save" });
		await save.evaluate((element, id) => {
			element
				.closest("form")!
				.querySelector<HTMLInputElement>('input[type="hidden"][name*="orderId"]')!.value =
				String(id);
		}, planned.id);
		await app.submit(save);
		expect(await app.issues()).toContain("Start the job first");
		expect([await snapshot(planned.id), await snapshot(own.id)]).toEqual(before);
	});

	test("choosing the same return saves both legs of a round trip", async () => {
		const { page } = app;
		const [own] = await rows<Order>(
			`select id, number from "order" where engineer_id = ? and status = 'in_progress' limit 1`,
			[(await me()).id],
		);
		await app.go(`/my/${own.number}`);
		await page.getByRole("button", { name: "Register time" }).click();
		const dialog = page.getByRole("dialog");
		await dialog.getByLabel("Start").fill("");
		await dialog.getByLabel("End").fill("");
		await dialog.getByLabel("Travel there (minutes)").fill("20");
		await dialog.getByLabel("Distance there (km)").fill("14");
		await dialog.getByRole("switch", { name: "Return trip" }).click();
		await dialog.getByRole("button", { name: "Same trip back" }).click();
		await dialog.getByRole("button", { name: "Save" }).click();
		await app.toast("Time saved");
		expect(
			await rows(
				"select travel_to_minutes,travel_back_minutes,distance_to,distance_back from order_time where order_id = ? order by id desc limit 1",
				[own.id],
			),
		).toEqual([
			{ travel_to_minutes: 20, travel_back_minutes: 20, distance_to: 14, distance_back: 14 },
		]);
	});
});
