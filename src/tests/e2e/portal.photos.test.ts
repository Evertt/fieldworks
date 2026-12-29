/**
 * Photos added to an order later, as SHLTR's engineer on a phone: the photos card shrinks a photo,
 * sends it, shows it and deletes it again; the unit's page counts the order's photos. And the
 * office's photos card works without JavaScript: the photo goes as it is, unshrunk. Who may add or
 * delete which photo, the limits and isolation are in
 * `src/tests/unit/lib/orders/server/photos-later.spec.ts`.
 */
import { describe, expect, onTestFinished, test } from "vite-plus/test";

import {
	baseURL,
	fixture,
	isRemote,
	mobileViewport,
	newContext,
	organizations,
	rows,
	signInContext,
	useApp,
	users,
} from "./app.ts";

const { shltr } = organizations;
const app = useApp({ user: users.shltrEngineer, viewport: mobileViewport });

/** A real PNG of 8×4 pixels, which the browser can decode and shrink. */
const png = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAgAAAAECAIAAAA8r+mnAAAAEUlEQVR4nGM4EaCBFTFQTwIA5M0oATp8j7wAAAAASUVORK5CYII=",
	"base64",
);

/** One of Lev's orders he works on today or later, with a unit: its id, number and unit's serial. */
async function levsOrder() {
	const [found] = await rows<{ id: number; number: string; serial: string }>(
		`select o.id, o.number, e.serial_number as serial from "order" o
		 join engineer en on en.id = o.engineer_id join user u on u.id = en.user_id
		 join order_unit ou on ou.order_id = o.id join equipment e on e.id = ou.equipment_id
		 where u.email = ? and o.organization_id = ? and o.status in ('scheduled', 'on_the_way', 'in_progress')
		 order by o.id limit 1`,
		[users.shltrEngineer, shltr.id],
	);
	return found;
}

const photosOf = (orderId: number) =>
	rows<{ id: number; content_type: string; size: number }>(
		`select id, content_type, size from order_photo where order_id = ? order by position`,
		[orderId],
	);

describe("photos added later", () => {
	test("the engineer adds a shrunk photo on site, sees it, and deletes it", async () => {
		const order = await levsOrder();
		expect(order).toBeDefined();
		const before = (await photosOf(order.id)).length;
		await app.go(`/my/${order.number}`);
		const start = app.page.getByRole("button", { name: "Start job" });
		if (await start.count()) {
			await start.click();
			await app.toast("Job started");
		}
		const card = app.page.locator("[data-photos-card]");
		await app.page
			.getByRole("link", { name: `Add a photo for ${order.serial}`, exact: true })
			.click();
		await expect
			.poll(() => card.getByLabel("Unit", { exact: true }).locator("option:checked").innerText())
			.toBe(order.serial);
		await card.getByLabel("When", { exact: true }).selectOption("before");
		await card.getByLabel("Caption for the customer").fill("Wheel on arrival");
		await card.getByRole("button", { name: "Upload photos" }).click();
		const missing = card.getByText("Choose one or more photos first.");
		await missing.waitFor();
		await expect
			.poll(() =>
				card.locator("[data-photo-add]").evaluate((button) => button === document.activeElement),
			)
			.toBe(true);
		await card
			.locator("[data-photo-picker] input[type=file]")
			.setInputFiles({ name: "plaat.png", mimeType: "image/png", buffer: png });
		await card.getByRole("button", { name: "Remove photo 1" }).waitFor();
		await missing.waitFor({ state: "hidden" });
		const guard = app.page.locator("[data-visit-edit]");
		await guard.getByText(/Unsaved changes/).waitFor();
		expect(await app.page.locator("#complete canvas").count()).toBe(2);
		expect(await card.locator("[data-photo-picker]").getAttribute("data-invalid")).toBeNull();
		await app.submit(guard.getByRole("button", { name: "Save and continue" }));
		await app.toast("Photos added");

		const after = await photosOf(order.id);
		expect(after).toHaveLength(before + 1);
		const added = after.at(-1)!;
		expect(added.content_type).toBe("image/jpeg");
		await card.locator(`[data-order-photo="${added.id}"]`).waitFor();

		await card.getByText("Wheel on arrival").waitFor();
		await card.locator("[data-photo-group]").getByText("Before", { exact: true }).waitFor();
		// The unit's page counts it with the order.
		await app.go(`/my/equipment/${encodeURIComponent(order.serial)}`);
		expect(
			await app.page
				.locator(`[data-order="${order.number}"] [data-photo-count]`)
				.getAttribute("data-photo-count"),
		).toBe(String(before + 1));

		await app.go(`/my/${order.number}`);
		await card.locator(`[data-edit-photo="${added.id}"]`).click();
		const dialog = app.page.getByRole("dialog");
		await dialog.getByLabel("Unit", { exact: true }).selectOption("");
		await dialog.getByRole("checkbox", { name: "Internal only" }).click();
		await app.submit(dialog.getByRole("button", { name: "Save" }));
		await app.toast("Photo details saved");
		await card
			.locator("[data-photo-group]")
			.getByText(/Internal only/)
			.waitFor();
		expect((await photosOf(order.id)).length).toBe(before + 1);
		await card.locator(`[data-delete-photo="${added.id}"]`).click();
		await app.submit(app.page.getByRole("alertdialog").getByRole("button", { name: "Delete" }));
		await app.toast("Photo deleted");
		expect((await photosOf(order.id)).map((photo) => photo.id)).not.toContain(added.id);
		await card.locator(`[data-order-photo="${added.id}"]`).waitFor({ state: "detached" });
	});

	test("switching units while uploading keeps the first file with its own unit and phase", async () => {
		const [order] = await fixture<{ id: number; number: string; customer_id: number }>(
			`insert into "order"(organization_id,customer_id,number,description,type,priority,status,engineer_id)
			select e.organization_id,unit.customer_id,'PHOTO-108','Two doors','repair','normal','in_progress',e.id
			from engineer e join user u on e.user_id=u.id join equipment unit on unit.organization_id=e.organization_id
			where e.organization_id=? and u.email=? group by unit.customer_id having count(*)>=2 order by unit.customer_id limit 1
			returning id,number,customer_id`,
			[shltr.id, users.shltrEngineer],
		);
		onTestFinished(async () => {
			await fixture('delete from "order" where organization_id=? and id=?', [shltr.id, order.id]);
		});
		const units = await rows<{ id: number; serial: string }>(
			"select id,serial_number serial from equipment where organization_id=? and customer_id=? order by id limit 2",
			[shltr.id, order.customer_id],
		);
		for (const [index, unit] of units.entries()) {
			await fixture(
				"insert into order_unit(organization_id,order_id,customer_id,equipment_id,position) values(?,?,?,?,?)",
				[shltr.id, order.id, order.customer_id, unit.id, index],
			);
		}
		const { page } = app;
		await app.go(`/my/${order.number}`);
		const card = page.locator("[data-photos-card]");
		const form = card.locator("[data-add-photos]").first();
		const choose = async (index: number, phase: string) => {
			const serial = units[index].serial;
			await page.getByRole("link", { name: `Add a photo for ${serial}`, exact: true }).click();
			await expect
				.poll(() => form.getByLabel("Unit", { exact: true }).locator("option:checked").innerText())
				.toBe(serial);
			await form.getByLabel("When", { exact: true }).selectOption(phase);
			await form
				.locator("input[type=file]")
				.setInputFiles({ name: phase + ".png", mimeType: "image/png", buffer: png });
			await form.getByRole("button", { name: "Remove photo 1" }).waitFor();
		};
		const send = () => form.getByRole("button", { name: "Upload photos" }).click();
		await choose(0, "before");
		await page.route(
			(url) => isRemote(url.href, "addPhotos"),
			async (route) => {
				await choose(1, "after");
				await route.continue();
			},
			{ times: 1 },
		);
		await send();
		await app.toast("Photos added");
		await form.getByRole("button", { name: "Remove photo 1" }).waitFor();
		await send();
		await expect
			.poll(async () =>
				rows(
					`select u.equipment_id unit,p.phase from order_photo p join order_photo_unit u on u.photo_id=p.id
			 where p.order_id=? order by p.position`,
					[order.id],
				),
			)
			.toEqual([
				{ unit: units[0].id, phase: "before" },
				{ unit: units[1].id, phase: "after" },
			]);
		await expect.poll(() => card.locator("[data-photo-group]").count()).toBe(2);
		for (const phase of ["", "after"]) {
			await choose(0, phase);
			await send();
			await expect.poll(() => card.locator("[data-order-photo]").count()).toBe(phase ? 4 : 3);
		}
		const pair = card.locator("[data-photo-pair]");
		await pair.waitFor();
		const photos = await photosOf(order.id);
		expect(
			await pair
				.locator("[data-order-photo]")
				.evaluateAll((images) => images.map((image) => image.getAttribute("data-order-photo"))),
		).toEqual([String(photos[0].id), String(photos[3].id)]);
		await pair.locator(`[data-edit-photo="${photos[3].id}"]`).click();
		const dialog = page.getByRole("dialog");
		const caption = dialog.getByLabel("Caption for the customer");
		const suggestion = `${units[0].serial} after the work`;
		expect(await caption.inputValue()).toBe("");
		await dialog.getByRole("button", { name: `Use “${suggestion}”` }).click();
		expect(await caption.inputValue()).toBe(suggestion);
		await app.submit(dialog.getByRole("button", { name: "Save" }));
		await pair.getByText(suggestion).waitFor();
		const edit = pair.locator(`[data-edit-photo="${photos[3].id}"]`);
		await edit.click();
		await dialog.getByLabel("Unit", { exact: true }).selectOption(String(units[1].id));
		expect(await caption.inputValue()).toBe("");
		await dialog.getByLabel("Unit", { exact: true }).selectOption(String(units[0].id));
		await caption.fill("View from the loading dock");
		await app.submit(dialog.getByRole("button", { name: "Save" }));
		await pair.getByText("View from the loading dock").waitFor();
		await edit.click();
		await dialog.getByLabel("When", { exact: true }).selectOption("");
		expect(await caption.inputValue()).toBe("View from the loading dock");
		await app.submit(dialog.getByRole("button", { name: "Save" }));
		await pair.waitFor({ state: "detached" });
		expect(await photosOf(order.id)).toEqual(photos);
	});

	test("without JavaScript, the office adds a photo as it is", async () => {
		const order = await levsOrder();
		const before = (await photosOf(order.id)).length;
		const browser = app.page.context().browser()!;
		const context = await newContext(browser, { javaScriptEnabled: false });
		try {
			await signInContext(context, users.shltrPlanner);
			const page = await context.newPage();
			await page.goto(`${baseURL}/orders/${order.number}`);
			if (!before) await page.getByRole("button", { name: "Photos", exact: true }).click();
			const form = page.locator("[data-add-photos]");
			await form
				.locator("input[type=file]")
				.setInputFiles({ name: "plaat.png", mimeType: "image/png", buffer: png });
			await Promise.all([
				page.waitForLoadState("load"),
				form.getByRole("button", { name: "Upload photos" }).click(),
			]);
			await expect.poll(async () => (await photosOf(order.id)).length).toBe(before + 1);
			// Not shrunk: the PNG as it was chosen.
			expect((await photosOf(order.id)).at(-1)).toMatchObject({
				content_type: "image/png",
				size: png.byteLength,
			});
		} finally {
			await context.close();
		}
	});
});
