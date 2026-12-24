/**
 * Undo of deleting orders: from an order's page it asks nothing, and its toast brings the order
 * back with its lines and photo, with a link to it; the list's bulk delete still asks. What a
 * deletion keeps, puts back and refuses is `src/tests/unit/lib/orders/server/undo.spec.ts`'s.
 */
import { beforeAll, describe, expect, test } from "vite-plus/test";

import {
	addRow,
	askToDelete,
	fixture,
	organizations,
	quiet,
	rows,
	useApp,
	users,
	value,
} from "./app.ts";

const { north } = organizations;
const app = useApp({ user: users.planner });

/** A real PNG of 8×4 pixels, which the browser can decode and shrink. */
const png = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAgAAAAECAIAAAA8r+mnAAAAEUlEQVR4nGM4EaCBFTFQTwIA5M0oATp8j7wAAAAASUVORK5CYII=",
	"base64",
);

interface Order {
	id: number;
	number: string;
}
let orders: Order[];
/** Their customer, whose list one page shows. */
let customer: string;

beforeAll(async () => {
	// Scheduled ones with lines, which nothing refers to.
	const found = await rows<Order & { customer: string }>(
		`select o.id, o.number, c.code as customer from "order" o
		 join customer c on c.id = o.customer_id
		 where o.organization_id = ? and o.status = 'scheduled'
		   and not exists (select 1 from order_photo p where p.order_id = o.id)
		   and exists (select 1 from order_line l where l.order_id = o.id)
		 order by o.id desc`,
		[north.id],
	);
	const byCustomer = Map.groupBy(found, (order) => order.customer);
	const [code, theirs] = [...byCustomer].find(([, picked]) => picked.length >= 3)!;
	customer = code;
	orders = theirs.slice(0, 3);
	expect(orders).toHaveLength(3);
});

const undoOf = (text: string) =>
	app.page
		.locator("[data-sonner-toast]")
		.filter({ hasText: text })
		.getByRole("button", { name: "Undo" });
/** What an order's rows say. */
const stored = async ({ id }: Order) => ({
	order: await rows(`select * from "order" where id = ?`, [id]),
	lines: await rows("select * from order_line where order_id = ? order by id", [id]),
	photos: await rows("select * from order_photo where order_id = ? order by id", [id]),
});
const existing = (picked: Order[]) =>
	value<number>(
		`select count(*) from "order" where id in (${picked.map(() => "?").join(", ")})`,
		picked.map(({ id }) => id),
	);

describe("in North", () => {
	test("deleting from the page asks nothing, and Undo brings the order back whole", async () => {
		const { page } = app;
		const [order] = orders;
		await app.go(`/orders/${order.number}`);
		await addRow(page).getByRole("button", { name: "Photos", exact: true }).click();
		const card = page.locator("[data-photos-card]");
		await card
			.locator("[data-photo-picker] input[type=file]")
			.setInputFiles({ name: "door.png", mimeType: "image/png", buffer: png });
		await card.getByRole("button", { name: "Remove photo 1" }).waitFor();
		await app.submit(card.getByRole("button", { name: "Upload photos" }));
		const photo = card.locator("[data-order-photo]").first();
		await photo.waitFor();
		await quiet(page);
		const before = await stored(order);
		expect(before.photos.length).toBeGreaterThan(0);
		expect(before.lines.length).toBeGreaterThan(0);

		await askToDelete(page);
		await page.waitForURL((url) => url.pathname === "/orders");
		expect(await page.getByRole("alertdialog").count()).toBe(0);
		await app.tableSettled();
		expect(await existing([order])).toBe(0);

		await undoOf(`${order.number} deleted`).click();
		await app.page.getByText("Undone", { exact: true }).waitFor();
		expect(await stored(order)).toEqual(before);
		// Nobody is taken there by itself.
		expect(app.path()).toBe("/orders");

		await page.getByRole("link", { name: `Open ${order.number}` }).click();
		await page.waitForURL((url) => url.pathname === `/orders/${order.number}`);
		await photo.waitFor();
		// Its file is still in the store.
		await expect
			.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth))
			.toBeGreaterThan(0);
	});

	test("after five searches, the last and earlier lists reflect deletion and Undo", async () => {
		const { page } = app;
		const number = "ORD-2026-99777";
		const [{ id }] = await fixture<{ id: number }>(
			`insert into "order" (organization_id, number, customer_id, type, status, priority, description)
			 select organization_id, ?, id, 'inspection', 'quote', 'normal', 'Undo test'
			 from customer where organization_id = ? limit 1 returning id`,
			[number, north.id],
		);
		try {
			await app.go("/orders");
			const row = page.locator(`tbody tr[data-row-id="${id}"]`);
			const search = page.getByLabel("Search orders…");
			const find = async (q: string) => {
				await search.fill(q);
				await page.waitForURL((url) => url.searchParams.get("q") === q);
				await app.tableSettled();
			};
			// Of five searches, revisit one of the four newest that the server refreshes.
			const earlier = number.slice(0, -2);
			for (let length = number.length - 4; length <= number.length; length++) {
				await find(number.slice(0, length));
				await row.waitFor();
			}
			await row.getByRole("link", { name: number }).click();
			await askToDelete(page);
			await page.waitForURL((url) => url.pathname === "/orders");
			await app.tableSettled();
			expect(await page.locator("main").innerText()).not.toContain(
				"Requested update was not handled",
			);
			expect(await search.inputValue()).toBe(number);
			await page.getByText("No orders found").waitFor();
			await find(earlier);
			await expect.poll(() => row.count()).toBe(0);
			await undoOf(`${number} deleted`).click();
			await expect.poll(() => row.count()).toBe(1);
			await find(number);
			await expect.poll(() => row.count()).toBe(1);
		} finally {
			await fixture('delete from "order" where organization_id = ? and id = ?', [north.id, id]);
		}
	});

	test("a bulk delete still asks, and offers Undo", async () => {
		const { page } = app;
		const picked = orders.slice(1);
		await app.go(`/orders?customer=${customer}&status=scheduled`);
		await app.tableSettled();
		for (const { number } of picked) {
			await page
				.locator('[data-slot="data-table"] tbody tr', { hasText: number })
				.getByRole("checkbox", { name: "Select row" })
				.click();
		}
		await page
			.getByRole("region", { name: "Actions on the selected rows" })
			.getByRole("button", { name: "More actions" })
			.click();
		await page.getByRole("menuitem", { name: "Delete" }).click();
		const dialog = page.getByRole("alertdialog");
		await dialog.waitFor();
		expect(await existing(picked)).toBe(2);
		await dialog.getByRole("button", { name: "Delete" }).click();
		await undoOf("2 deleted").waitFor();
		expect(await existing(picked)).toBe(0);

		await undoOf("2 deleted").click();
		await app.toast("Undone");
		expect(await existing(picked)).toBe(2);
		// Two came back: there's no one page to open.
		expect(await page.getByRole("link", { name: /^Open / }).count()).toBe(0);
	});
});
