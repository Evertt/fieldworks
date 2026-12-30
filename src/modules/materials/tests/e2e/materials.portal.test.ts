import { readFileSync } from "node:fs";

import { describe, expect, test } from "vite-plus/test";
import { prepareZXingModule, writeBarcode, type WriterOptions } from "zxing-wasm/writer";

import {
	baseURL,
	isRemote,
	mobileViewport,
	organizations,
	rows,
	unbalancedStock,
	useApp,
	users,
	value,
} from "#e2e/app.ts";
import { signBoth } from "#e2e/portal-helpers.ts";

const { north } = organizations;
const app = useApp({ user: users.engineer, viewport: mobileViewport });

/** The engineer the field engineer's account is linked to. */
const me = async () =>
	(
		await rows<{ id: number; user_id: string }>(
			`select e.id, e.user_id from engineer e join user u on u.id = e.user_id
			 where u.email = ? and e.organization_id = ?`,
			[users.engineer, north.id],
		)
	)[0];
const movements = (number: string) =>
	rows<{ material_id: number; quantity: number; kind: string }>(
		`select material_id, quantity, kind from stock_movement
		 where order_number = ? and organization_id = ? order by id`,
		[number, north.id],
	);
const stockOf = (materialId: number) =>
	value<number>(`select stock from material where id = ?`, [materialId]);
const lineCount = (orderId: number) =>
	value<number>(`select count(*) from order_line where order_id = ?`, [orderId]);

/**
 * The materials card on the engineer portal's order page (`portal.order`): what they used on a job,
 * which they change while it's in progress, taking or returning stock like the office's order form.
 */
describe("the engineer portal's materials card", () => {
	let job: { id: number; number: string };

	test("a job that hasn't started shows its materials, without a form", async () => {
		const { page } = app;
		// Their latest scheduled job: the portal's own e2e works on their first.
		[job] = await rows<{ id: number; number: string }>(
			`select id, number from "order" where engineer_id = ? and status = 'scheduled'
			 order by scheduled_for desc limit 1`,
			[(await me()).id],
		);
		await app.go(`/my/${job.number}`);
		const card = page.locator('[data-slot="card"]', { hasText: "Materials" }).first();
		await card.waitFor();
		expect(await card.getByRole("button", { name: "Save materials" }).count()).toBe(0);
	});

	test("once started, a material used comes out of stock, the same way as in the office", async () => {
		const { page } = app;
		await page.getByRole("button", { name: "Start job" }).click();
		await app.toast("Job started");
		await page.getByRole("button", { name: "Add material" }).waitFor();

		// A button can look as if it fits while its text runs into its neighbour.
		for (const [locale, add, save] of [
			["nl", "Materiaal toevoegen", "Materialen opslaan"],
			["en", "Add material", "Save materials"],
		]) {
			await page.context().addCookies([{ name: "PARAGLIDE_LOCALE", value: locale, url: baseURL }]);
			await app.go(`/my/${job.number}`);
			for (const width of [375, 402]) {
				await page.setViewportSize({ width, height: mobileViewport.height });
				for (const name of [add, save]) {
					const button = page.getByRole("button", { name, exact: true });
					await button.waitFor();
					expect(
						await button.evaluate((element) => {
							const bounds = element.getBoundingClientRect();
							const range = document.createRange();
							range.selectNodeContents(element);
							const content = range.getBoundingClientRect();
							return (
								bounds.left >= 0 &&
								bounds.right <= innerWidth &&
								bounds.height >= 44 &&
								content.left >= bounds.left + 4 &&
								content.right <= bounds.right - 4 &&
								content.top >= bounds.top &&
								content.bottom <= bounds.bottom
							);
						}),
						`${name} at ${width}`,
					).toBe(true);
				}
			}
		}
		await page.setViewportSize(mobileViewport);

		const [part] = await rows<{ id: number; name: string; stock: number }>(
			`select id, name, stock from material where organization_id = ? and unit = 'pcs'
			 and stock >= 3 and id not in (select material_id from order_line where order_id = ?)
			 order by id limit 1`,
			[north.id, job.id],
		);
		const before = await movements(job.number);
		const lines = await lineCount(job.id);
		await page.getByRole("button", { name: "Add material" }).click();
		const line = page.locator("[data-line]").last();
		// A new line opens the search: by words of the name or the number, in any order.
		const search = page.getByPlaceholder("Search by name or number…");
		await search.waitFor();
		// Looking for a part is harmless. A draft appears alongside the signature pads.
		const signOff = page.locator("#complete");
		const guard = signOff.locator("[data-visit-edit]");
		expect(await guard.count()).toBe(0);
		const sku = await value<string>(`select sku from material where id = ?`, [part.id]);
		await search.fill(`${sku} ${part.name.split(" ")[0].toUpperCase()}`);
		await page.getByRole("option", { name: part.name }).click();
		await line.getByRole("combobox", { name: `Material: ${part.name}` }).waitFor();
		await line.getByLabel("Quantity").fill("2");
		await guard.getByText("Unsaved changes · Materials").waitFor();
		expect(await signOff.locator("canvas").count()).toBe(2);
		expect(await stockOf(part.id)).toBe(part.stock);
		await guard.getByRole("button", { name: "Review changes" }).click();
		expect(await line.getByLabel("Quantity").inputValue()).toBe("2");
		// Commit once, then lose the response. A fresh check must settle it,
		// even if a cached read would still show the old quantity.
		await page.route(
			(url) => isRemote(url.href, "saveFieldMaterials"),
			async (route) => {
				await route.fetch();
				await route.abort("failed");
			},
			{ times: 1 },
		);
		await app.expectingErrors(async () => {
			await guard.getByRole("button", { name: "Save and continue" }).click();
			await guard.waitFor({ state: "detached" });
		});
		expect(await signOff.locator("canvas").count()).toBe(2);

		expect(await lineCount(job.id)).toBe(lines + 1);
		expect(
			await value(`select quantity from order_line where order_id = ? and material_id = ?`, [
				job.id,
				part.id,
			]),
		).toBe(2);
		expect((await movements(job.number)).slice(before.length)).toEqual([
			{ material_id: part.id, quantity: -2, kind: "consumption" },
		]);
		expect(await stockOf(part.id)).toBe(part.stock - 2);
		expect(await unbalancedStock(north.id)).toEqual([]);

		// More than there is is refused on the line, naming what's available, and changes nothing.
		await line.getByLabel("Quantity").fill(String(part.stock + 5));
		await app.submit(page.getByRole("button", { name: "Save materials" }));
		expect(await app.issues()).toEqual([`Only ${part.stock} pcs of ${part.name} in stock`]);
		expect(await stockOf(part.id)).toBe(part.stock - 2);
		expect((await movements(job.number)).slice(before.length)).toHaveLength(1);
		await guard.getByRole("button", { name: "Discard changes" }).click();
		await page.getByRole("alertdialog").getByRole("button", { name: "Discard changes" }).click();
		await guard.waitFor({ state: "detached" });
		expect(await line.getByLabel("Quantity").inputValue()).toBe("2");
		expect(await stockOf(part.id)).toBe(part.stock - 2);
	});

	test("choosing the material a line has already leaves where it comes from", async () => {
		const { page } = app;
		const [line] = await rows<{ id: number; material_id: number; name: string }>(
			`select l.id, l.material_id, m.name from order_line l join material m on m.id = l.material_id
			 where l.order_id = ? order by l.id desc limit 1`,
			[job.id],
		);
		// Taken from the warehouse, while their own van has it too.
		const engineer = (await me()).id;
		await rows(
			`insert into stock_location (organization_id, name, engineer_id, active) values (?, 'Van E2E', ?, 1)`,
			[north.id, engineer],
		);
		await rows(
			`insert into stock_movement (organization_id, material_id, quantity, kind, created_at)
			 values (?, ?, 5, 'transfer', 0), (?, ?, -5, 'transfer', 0)`,
			[north.id, line.material_id, north.id, line.material_id],
		);
		await rows(
			`insert into stock_movement_location (organization_id, movement_id, location_id)
			 select organization_id, max(id), (select max(id) from stock_location) from stock_movement
			 where material_id = ? and quantity = 5 and kind = 'transfer' group by organization_id`,
			[line.material_id],
		);
		await rows(
			`insert into component (organization_id, equipment_id, number, name, material_id, position)
			 select organization_id, equipment_id, 'OC-E2E', 'Roller', ?, 0 from order_unit where order_id = ?`,
			[line.material_id, job.id],
		);
		const before = await movements(job.number);
		await app.go(`/my/${job.number}`);
		const marks = await signBoth(page);
		const signed = await marks();
		const shown = page.locator("[data-line]").last();
		await shown.getByRole("combobox", { name: `Material: ${line.name}` }).click();
		const heading = page.getByText("Suggested for this job");
		await heading.waitFor();
		const suggestion = page.getByRole("option", { name: "In your van" });
		await suggestion.waitFor();
		const choices = page.getByRole("listbox").getByRole("option");
		expect(await choices.filter({ hasText: line.name }).count()).toBe(1);
		const search = page.getByPlaceholder("Search by name or number…");
		const sku = await value<string>("select sku from material where id = ?", [line.material_id]);
		await search.fill(sku);
		await heading.waitFor({ state: "hidden" });
		expect(await choices.first().innerText()).toContain(line.name);
		await search.clear();
		await suggestion.click();
		expect(await movements(job.number)).toEqual(before);
		expect(await shown.getByLabel("Taken from", { exact: true }).inputValue()).toBe("");
		await page.getByRole("button", { name: "Save materials" }).click();
		await app.toast("Materials saved");
		expect(await marks()).toEqual(signed);
		expect(await movements(job.number)).toEqual(before);
	});

	test("a part that isn't in the list is added by the name they looked for", async () => {
		const { page } = app;
		await app.go(`/my/${job.number}`);
		const marks = await signBoth(page);
		const lines = await page.locator("[data-line]").count();
		await page.getByRole("button", { name: "Add material" }).click();
		await page.getByPlaceholder("Search by name or number…").fill("Odd hinge bolt");
		await page.getByText("No material found.").waitFor();
		await page.getByRole("option", { name: "Add “Odd hinge bolt”" }).click();

		const dialog = page.getByRole("dialog", { name: "Part outside the catalogue" });
		expect(await dialog.getByLabel("Part", { exact: true }).inputValue()).toBe("Odd hinge bolt");
		// The price is the office's.
		expect(await dialog.getByText("€").count()).toBe(0);
		await dialog.getByLabel("Quantity").fill("3");
		await dialog.getByRole("button", { name: "Save" }).click();
		await app.toast("Part saved");
		await expect.poll(marks).toEqual(["", ""]);
		await page.locator("[data-loose-part]", { hasText: "Odd hinge bolt" }).waitFor();
		// The line they were filling in was only there to look it up.
		expect(await page.locator("[data-line]").count()).toBe(lines);
		expect(
			await rows(`select name, quantity, unit_price from loose_part where order_id = ?`, [job.id]),
		).toEqual([{ name: "Odd hinge bolt", quantity: 3, unit_price: null }]);
	});

	test("scans packaging into a draft, keeping the quantity when the same roller is scanned again", async () => {
		const { page } = app;
		const [roller, kit, seal] = await rows<{ id: number; name: string; stock: number }>(
			`select id, name, stock from material where organization_id = ? and unit = 'pcs'
			and id not in (select material_id from order_line where order_id = ?) order by id limit 3`,
			[north.id, job.id],
		);
		await rows(
			`update material set supplier_code = case when id = ? then 'ROLL-17' else '4006381333931' end
			where id in (?,?,?)`,
			[roller.id, roller.id, kit.id, seal.id],
		);
		const before = await movements(job.number);
		await app.go(`/my/${job.number}`);
		await page.getByRole("button", { name: "Add material" }).click();
		const line = page.locator("[data-line]").last();
		const scan = page.getByRole("button", { name: "Scan material" });
		const manual = page.getByRole("button", { name: "Search instead" });
		await page.evaluate(() => {
			Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
				configurable: true,
				value: async () => {
					throw new DOMException("Denied", "NotAllowedError");
				},
			});
		});
		await scan.click();
		await page.locator('[data-scan-blocked="denied"]').waitFor();
		// Give the actual packaged decoder a video of the label on a dark background.
		prepareZXingModule({
			overrides: {
				wasmBinary: readFileSync(
					new URL(import.meta.resolve("zxing-wasm/writer/zxing_writer.wasm")),
				),
			},
		});
		async function showLabel(code: string, format: WriterOptions["format"], retry = false) {
			const { image } = await writeBarcode(code, { format, scale: 3 });
			await page.evaluate(
				(source) => {
					Object.defineProperty(window, "BarcodeDetector", {
						configurable: true,
						value: undefined,
					});
					Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
						configurable: true,
						value: async () => {
							const label = new Image();
							label.src = source;
							await label.decode();
							const camera = document.createElement("canvas");
							camera.width = 640;
							camera.height = 480;
							const context = camera.getContext("2d")!;
							const stream = camera.captureStream(10);
							function frame() {
								if (!stream.active) return;
								context.fillRect(0, 0, camera.width, camera.height);
								context.drawImage(
									label,
									(camera.width - label.width) / 2,
									(camera.height - label.height) / 2,
								);
								requestAnimationFrame(frame);
							}
							frame();
							return stream;
						},
					});
				},
				"data:image/png;base64," + Buffer.from(await image!.arrayBuffer()).toString("base64"),
			);
			await (retry ? page.getByRole("button", { name: "Try the camera again" }) : scan).click();
		}
		const quantity = line.getByLabel("Quantity");
		for (const amount of ["1", "2"]) {
			await showLabel("ROLL-17", "Code128", amount === "1");
			await page.locator("[data-qr-scanner]").waitFor({ state: "detached" });
			await line.getByRole("combobox", { name: `Material: ${roller.name}` }).waitFor();
			await expect
				.poll(() => quantity.evaluate((input) => input === document.activeElement))
				.toBe(true);
			expect(await quantity.inputValue()).toBe(amount);
			if (amount === "1") {
				await quantity.fill("2");
			}
			await line.getByRole("combobox", { name: `Material: ${roller.name}` }).click();
		}
		for (const [code, format] of [
			["000099", "Code128"],
			[`${baseURL}/q/0123456789abcdef01234567`, "QRCode"],
		] as const) {
			await showLabel(code, format);
			await page.locator("[data-scan-foreign]").waitFor();
			expect(app.path()).toBe(`/my/${job.number}`);
			await manual.click();
		}
		await showLabel("4006381333931", "EAN13");
		await page.getByText("Several materials match.", { exact: false }).waitFor();
		const choices = page.getByRole("listbox").getByRole("option");
		expect(await choices.count()).toBe(2);
		await choices.filter({ hasText: kit.name }).click();
		await line.getByRole("combobox", { name: `Material: ${kit.name}` }).waitFor();
		expect(await stockOf(roller.id)).toBe(roller.stock);
		expect(await movements(job.number)).toEqual(before);
	});
});
