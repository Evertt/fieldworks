import { beforeAll, expect, test } from "vite-plus/test";

import {
	fitsWidth,
	isRemote,
	mobileViewport,
	organizations,
	rows,
	useApp,
	value,
} from "#e2e/app.ts";

import { addUnits, orderUnits } from "./orders-helpers.ts";

const { north, south } = organizations;
const app = useApp({ viewport: mobileViewport });

// A missing control fails its step with its name, before the test times out without one.
beforeAll(() => app.page.setDefaultTimeout(15_000));

const next = () => app.page.getByRole("button", { name: "Continue", exact: true });
const back = () => app.page.getByRole("button", { name: "Back", exact: true });
/** The page has the one app bar with its heading, whichever way the order's page looks. */
const expectOneHeading = async () => {
	await expect.poll(() => app.page.locator("[data-app-bar] h1").count()).toBe(1);
	expect(await app.page.locator("h1").count()).toBe(1);
};
const atStep = (step: number) => app.page.locator(`[data-order-step="${step}"]`).waitFor();

async function prepare(description: string) {
	const { page } = app;
	const serial = await value<string>(
		"select serial_number from equipment where organization_id = ? limit 1",
		[north.id],
	);
	await app.go(`/planner/new?unit=${encodeURIComponent(serial)}`);
	await next().click();
	await page.getByRole("button", { name: "Repair", exact: true }).click();
	await next().click();
	await page.getByLabel("Description").fill(description);
	await next().click();
	await atStep(4);
	return page.getByRole("button", { name: "Create order" });
}

const created = (description: string) =>
	rows<{ number: string }>(
		'select number from "order" where description = ? and organization_id = ?',
		[description, north.id],
	);

/** A new order on a phone: the form in steps, from the planner's pages and the office's. */
test("a new order starts with the customer, and says what a step still needs", async () => {
	const { page } = app;
	await app.go("/planner");
	await page.getByRole("link", { name: "New order", exact: true }).click();
	await atStep(1);
	await page.getByText("Choose a customer", { exact: true }).waitFor();
	expect(await next().isDisabled()).toBe(true);
	expect(await fitsWidth(page)).toBe(true);
	if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/1-search.png` });
});

test("choosing a customer takes over the address and contact of their site", async () => {
	const { page } = app;
	const [customer] = await rows<{ name: string; site: string; city: string; phone: string }>(
		`select c.name, s.name as site, s.city, coalesce(s.contact_phone, c.phone) as phone
		 from customer c join customer_site s on s.customer_id = c.id
		 where c.organization_id = ? and exists (select 1 from equipment e where e.site_id = s.id)
		 group by c.id having count(*) = 1 limit 1`,
		[north.id],
	);
	await page.getByRole("searchbox").fill(customer.name);
	await page.locator("[data-step-customers]").getByText(customer.name, { exact: true }).click();
	const card = page.locator("[data-step-contact]");
	await card.getByText(customer.phone).first().waitFor();
	expect(await card.innerText()).toContain(customer.city);
	if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/1-contact.png` });

	await card.getByRole("button", { name: "Change contact" }).click();
	expect(await card.getByLabel("Phone").inputValue()).toBe(customer.phone);
	await card.getByLabel("Phone").fill("+31 6 1234 0000");
	await card.getByRole("button", { name: "Done" }).click();
	await card.getByText("+31 6 1234 0000").waitFor();
	await next().click();
	await atStep(2);
});

test("the planned date follows the start and Back preserves the edited end time", async () => {
	const { page } = app;
	expect(await next().isDisabled()).toBe(true);
	await page.getByRole("button", { name: "Repair", exact: true }).click();
	const tomorrow = page.getByRole("button", { name: "Tomorrow", exact: true });
	await tomorrow.click();
	expect(await tomorrow.getAttribute("aria-pressed")).toBe("true");
	await page.getByLabel("Scheduled for").fill("2033-06-07");
	expect(await page.getByLabel("Planned end date").inputValue()).toBe("2033-06-07");
	const when = page.getByRole("group", { name: "When" });
	expect(await when.locator('[aria-pressed="true"]').allInnerTexts()).toEqual([]);
	await page.getByLabel("End time").fill("10:30");
	if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/2-order.png` });
	expect(await fitsWidth(page)).toBe(true);
	await next().click();
	await atStep(3);
	await page.goBack();
	await atStep(2);
	expect(await page.getByLabel("End time").inputValue()).toBe("10:30");
	await next().click();
	await atStep(3);
});

test("making it saves every step's answers and shows the order on the planner's pages", async () => {
	const { page } = app;
	await page.getByLabel("Description").fill("Door sticks halfway");
	await addUnits(app, 0);
	const selected = page.locator('[data-order-step="3"] ol li:has(input[name*="equipmentIds"])');
	await selected.first().waitFor();
	expect(
		await selected
			.locator("span")
			.evaluateAll((spans) =>
				spans
					.filter((span) => span.scrollWidth > span.clientWidth + 1)
					.map((span) => span.outerHTML),
			),
	).toEqual([]);
	if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/3-work.png` });
	await next().click();
	await atStep(4);
	if (process.env.SHOTS) {
		await page.screenshot({ path: `${process.env.SHOTS}/4-extra.png`, fullPage: true });
	}
	expect(await fitsWidth(page)).toBe(true);
	// Back to the first and on again in the bar: nothing is lost.
	await page.locator("[data-order-step] nav button").nth(0).click();
	await atStep(1);
	await page.locator("[data-order-step] nav button").nth(3).click();
	await atStep(4);
	// Nor by leaving the form for another page and coming back to it.
	await page.getByRole("link", { name: "Day", exact: true }).click();
	await page.waitForURL(/\/planner\/day/);
	await page.goBack();
	await atStep(4);
	const result = await app.submit(page.getByRole("button", { name: "Create order" }));
	expect(result).not.toContain('"type":"invalid"');
	await page.waitForURL(/\/planner\/(?!new$)[^/]+$/);
	const number = decodeURIComponent(new URL(page.url()).pathname.split("/").at(-1)!);
	const [made] = await rows<Record<string, unknown> & { id: number }>(
		`select id, type, status, priority, description, contact_phone, contact_name,
		 scheduled_until - scheduled_for as seconds from "order"
		 where number = ? and organization_id = ?`,
		[number, north.id],
	);
	expect(made).toMatchObject({
		type: "repair",
		status: "scheduled",
		priority: "normal",
		description: "Door sticks halfway",
		contact_phone: "+31 6 1234 0000",
		// Untouched, so it follows the site's.
		contact_name: null,
		seconds: 2.5 * 3600,
	});
	expect(await orderUnits(made.id)).toHaveLength(1);
	expect(
		await value(`select count(*) from order_site where order_id = ?`, [made.id]),
		"the customer's only site",
	).toBe(1);
});

test("a customer's page fills them in, and a refused field's step is shown", async () => {
	const { page } = app;
	const code = await value<string>(
		`select c.code from customer c join customer_site s on s.customer_id = c.id
		 where c.organization_id = ? group by c.id having count(*) = 1 limit 1`,
		[north.id],
	);
	await app.go(`/planner/customers/${code}`);
	await page.getByRole("link", { name: "New order", exact: true }).click();
	await page.locator("[data-step-contact]").waitFor();
	await page.getByRole("button", { name: "Change contact" }).click();
	await page.getByLabel("Email").fill("not an address");
	await next().click();
	await atStep(2);
	await page.getByRole("button", { name: "Repair", exact: true }).click();
	await next().click();
	await page.getByLabel("Description").fill("Refused first");
	await next().click();
	await atStep(4);
	await page.getByRole("button", { name: "Create order" }).click();
	await atStep(1);
	expect(await app.issues()).not.toEqual([]);
	expect(await page.getByLabel("Email").evaluate((input) => input === document.activeElement)).toBe(
		true,
	);
});

test("the office's own form is in steps on a phone, from a unit with its customer and site", async () => {
	const { page } = app;
	const [unit] = await rows<{ id: number; serial: string; customer: string }>(
		`select e.id, e.serial_number as serial, c.name as customer from equipment e
		 join customer c on c.id = e.customer_id where e.organization_id = ? limit 1`,
		[north.id],
	);
	await app.go(`/orders/new?unit=${encodeURIComponent(unit.serial)}`);
	await page.locator("[data-step-contact]").getByText(unit.customer).first().waitFor();
	await next().click();
	await atStep(2);
	await page.getByRole("button", { name: "Repair", exact: true }).click();
	await next().click();
	await atStep(3);
	expect(
		await page
			.locator('input[type="checkbox"][name*="equipmentIds"]')
			.evaluateAll((all) => all.map((input) => (input as HTMLInputElement).value)),
	).toEqual([String(unit.id)]);
	await back().click();
	await atStep(2);
	if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/5-office.png` });
});

test("another tenant's customer and unit fill in nothing", async () => {
	const { page } = app;
	const serial = await value<string>(
		`select serial_number from equipment where organization_id = ?
		 and serial_number not in (select serial_number from equipment where organization_id = ?) limit 1`,
		[south.id, north.id],
	);
	await app.go(`/planner/new?unit=${encodeURIComponent(serial)}`);
	await page.locator("[data-step-customers]").waitFor();
	expect(await page.locator("[data-step-contact]").count()).toBe(0);
});

test("the planner can resume from New order after two tabs or discard without creating", async () => {
	const { page } = app;
	const description = "Inspect door tracks";
	await prepare(description);
	const reopen = async () => {
		for (const name of ["Day", "Customers", "To do", "New order"])
			await page.getByRole("link", { name, exact: true }).click();
		await page.locator("[data-order-drafts]").waitFor();
		await atStep(1);
		await page.locator("[data-step-customers]").waitFor();
	};
	await reopen();
	await page.locator("[data-order-drafts] summary").click();
	await page.getByText(description, { exact: true }).waitFor();
	await page.getByRole("button", { name: "Resume", exact: true }).click();
	await atStep(4);
	await back().click();
	await atStep(3);
	expect(await page.getByLabel("Description").inputValue()).toBe(description);
	expect(await page.locator('input[type="checkbox"][name*="equipmentIds"]').count()).toBe(1);
	await reopen();
	await page.locator("[data-order-drafts] summary").click();
	await page.getByRole("button", { name: "Discard draft" }).click();
	await atStep(1);
	expect(await page.locator("[data-order-drafts]").count()).toBe(0);
	expect(await created(description)).toEqual([]);
});

test("the first detail read can fail after commit without asking to create it again", async () => {
	const { page } = app;
	const description = "First read failed";
	const send = await prepare(description);
	let failedRead = false;
	await page.route(
		(url) => isRemote(url.href, "getOrder"),
		(route) => {
			failedRead = true;
			return route.abort("failed");
		},
		{ times: 1 },
	);
	const retry = page.getByRole("button", { name: "Open order again" });
	await app.expectingErrors(async () => {
		await send.click();
		await retry.waitFor();
		expect(failedRead).toBe(true);
	});
	const jobs = await created(description);
	expect(jobs).toHaveLength(1);
	await page.getByText(`Order ${jobs[0].number} created`).waitFor();
	expect(await send.count()).toBe(0);
	await expectOneHeading();
	await retry.click();
	await page.getByText(description, { exact: true }).first().waitFor();
	await expectOneHeading();
	expect(await created(description)).toEqual(jobs);
});

test("a created order has its heading and a way back while its details load", async () => {
	const { page } = app;
	const description = "Slow first read";
	const send = await prepare(description);
	const release = Promise.withResolvers<void>();
	await page.route(
		(url) => isRemote(url.href, "getOrder"),
		async (route) => {
			await release.promise;
			await route.continue();
		},
		{ times: 1 },
	);
	try {
		await send.click();
		await page.waitForURL((url) => /^\/planner\/(?!new$)[^/]+$/.test(url.pathname));
		await page.locator("[data-order-step]").waitFor({ state: "detached" });
		await expectOneHeading();
		await page.locator('[data-app-bar] [data-back="before"]').waitFor();
		expect(await page.getByText(description, { exact: true }).count()).toBe(0);
	} finally {
		release.resolve();
	}
	await page.getByText(description, { exact: true }).first().waitFor();
	await expectOneHeading();
	expect(await created(description)).toHaveLength(1);
});

test("after a lost create response the same request opens the only order", async () => {
	const { page } = app;
	const description = "Lost response";
	const send = await prepare(description);
	await page.route(
		(url) => isRemote(url.href, "createOrder"),
		async (route) => {
			await route.fetch();
			await route.abort("failed");
		},
		{ times: 1 },
	);
	await app.expectingErrors(async () => {
		await send.click();
		await page.getByText(/no confirmation yet/).waitFor();
	});
	const jobs = await created(description);
	expect(jobs).toHaveLength(1);
	await send.click();
	await page.waitForURL((url) => url.pathname === `/planner/${jobs[0].number}`);
	await page.getByText(description, { exact: true }).first().waitFor();
	expect(await created(description)).toEqual(jobs);
});

// Opt in to the longer race check without adding 20 creations to every CI run.
test.runIf(process.env.PLANNER_STRESS === "1")(
	"twenty consecutive creations, including delayed detail reads and immediate Back",
	{ timeout: 120_000 },
	async () => {
		const { page } = app;
		const seen = new Set<string>();
		for (let i = 0; i < 20; i++) {
			const description = `Door tracks stress ${i + 1}`;
			const send = await prepare(description);
			if (i % 2 === 0)
				await page.route(
					(url) => isRemote(url.href, "getOrder"),
					async (route) => {
						await new Promise((resolve) => setTimeout(resolve, 200));
						await route.continue();
					},
					{ times: 1 },
				);
			await send.click();
			await page.waitForURL((url) => /^\/planner\/(?!new$)[^/]+$/.test(url.pathname));
			const number = decodeURIComponent(new URL(page.url()).pathname.split("/").at(-1)!);
			if (i % 3 === 0) {
				await page.goBack();
				// Wait for the shallow step history to finish restoring before loading
				// the next fixture. A completed request must never be resubmittable.
				await page.waitForURL((url) => url.pathname === "/planner/new");
				// With the starting unit in the URL Contact can already be satisfied.
				await page.locator("[data-order-step]").waitFor();
				expect(await page.getByLabel("Description").inputValue()).toBe("");
				expect(await send.isVisible()).toBe(false);
			} else await page.getByText(description, { exact: true }).first().waitFor();
			expect(await created(description)).toEqual([{ number }]);
			seen.add(number);
		}
		expect(seen.size).toBe(20);
	},
);

test("a late receipt closes only its own draft and does not interrupt another new order", async () => {
	const { page } = app;
	const description = "Delayed receipt";
	const send = await prepare(description);
	const committed = Promise.withResolvers<void>();
	const release = Promise.withResolvers<void>();
	await page.route(
		(url) => isRemote(url.href, "createOrder"),
		async (route) => {
			const response = await route.fetch();
			committed.resolve();
			await release.promise;
			await route.fulfill({ response });
		},
		{ times: 1 },
	);
	try {
		await send.click();
		await committed.promise;
		for (const name of ["Day", "To do", "New order"])
			await page.getByRole("link", { name, exact: true }).click();
		await atStep(1);
		await page.getByRole("searchbox").fill("Test");
	} finally {
		release.resolve();
	}
	await app.toast("Order created");
	await page.locator("[data-order-drafts]").waitFor({ state: "detached" });
	expect(await page.getByRole("searchbox").inputValue()).toBe("Test");
	expect(await created(description)).toHaveLength(1);
});
