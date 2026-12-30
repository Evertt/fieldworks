/**
 * The checklists in the engineer portal, on a phone: Lev fills in each unit's checklist of one of
 * his inspection orders (each answer saved as he goes), completes them, and only then the order,
 * with his signature and the customer's; the office prints its work order. What the server does
 * with each answer and completion (who may change which checklist, its validity, what's logged,
 * another tenant's ids refused) is `portal.spec.ts`'s and `checklists.spec.ts`'s.
 */
import { describe, expect, test } from "vite-plus/test";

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
} from "#e2e/app.ts";
import { signBoth, signedInPage } from "#e2e/portal-helpers.ts";
import { printedSheet } from "#e2e/print.ts";

import { checklistsOfOrder, engineerOf, resultsOf, sign } from "./helpers.ts";

const shltr = organizations.shltr;
const app = useApp({ user: users.shltrEngineer, viewport: mobileViewport });
const page = () => app.page;

/** A unit's checklist card in the portal, by its serial number. */
const card = (serial: string) => page().locator(`[data-field-checklist="${serial}"]`);
/** A point of a card, by its text. */
const point = (serial: string, text: string) =>
	card(serial).locator(`[data-point="${text.replaceAll('"', '\\"')}"]`);

describe("Lev's inspection order", () => {
	let job: { id: number; number: string };
	let lev: number;

	test("has a checklist per unit with a template, to fill in once the job's started", async () => {
		lev = await engineerOf(users.shltrEngineer, shltr.id);
		// The one with the fewest points to answer.
		[job] = await rows<{ id: number; number: string }>(
			`select o.id, o.number from "order" o where o.engineer_id = ? and o.status = 'scheduled'
			 and o.type = 'inspection' and exists (select 1 from checklist c where c.order_id = o.id)
			 order by (select count(*) from checklist_result r join checklist c on c.id = r.checklist_id
				where c.order_id = o.id), o.scheduled_for limit 1`,
			[lev],
		);
		expect(job, "Lev has a planned inspection with checklists").toBeDefined();
		const checklists = await checklistsOfOrder(job.id);
		await app.go(`/my/${job.number}`);
		const section = page().locator("[data-field-checklists]");
		await section.waitFor();
		// Before the job's started, they show what's on them, to read.
		expect(await section.getByRole("button", { name: "Complete checklist" }).count()).toBe(0);
		await page().getByRole("button", { name: "Start job" }).click();
		await section.getByRole("button", { name: "Complete checklist" }).first().waitFor();
		expect(await section.getByRole("button", { name: "Complete checklist" }).count()).toBe(
			checklists.length,
		);
		for (const checklist of checklists) {
			const points = await resultsOf(checklist.id);
			await expect
				.poll(() => card(checklist.serial_number).innerText())
				.toContain(`0/${points.length} points`);
			// Three big buttons per point.
			expect(await card(checklist.serial_number).getByRole("button", { name: "OK" }).count()).toBe(
				points.length,
			);
		}
		expect(await fitsWidth(page())).toBe(true);
	});

	test("a failed checklist offers a retry next to the signature pads", async () => {
		const key = "fieldworks:crash:part:checklists/portal.order/checklists";
		const retry = page()
			.locator("[data-visit-progress]")
			.getByRole("button", { name: /Try again/ });
		await page().evaluate((key) => sessionStorage.setItem(key, "99"), key);
		try {
			await app.expectingErrors(async () => {
				await app.go(`/my/${job.number}`);
				await retry.waitFor();
			});
			expect(await page().locator("#complete canvas").count()).toBe(2);
		} finally {
			await page().evaluate((key) => sessionStorage.removeItem(key), key);
		}
		await retry.click();
		await page().locator("[data-field-checklists]").waitFor();
		await retry.waitFor({ state: "detached" });
		expect(await page().locator("#complete canvas").count()).toBe(2);
	});

	test("a failed customer remark survives, can be retried and discarded back to the last receipt", async () => {
		const [first] = await checklistsOfOrder(job.id);
		const field = page().locator(`#remarks-${first.id}`);
		const guard = page().locator("#complete [data-visit-edit]");
		const fail = async (value: string) => {
			await page().route(
				(url) => isRemote(url.href, "remarkForCustomer"),
				(route) => route.abort("failed"),
				{ times: 1 },
			);
			await app.expectingErrors(async () => {
				await field.fill(value);
				await field.blur();
				await guard.getByRole("alert").waitFor();
			});
			expect(await field.inputValue()).toBe(value);
			expect(await page().locator("#complete canvas").count()).toBe(2);
		};
		const advice = "Replace the top hinge.";
		const marks = await signBoth(page());
		const signed = await marks();
		await fail(advice);
		expect(await marks()).toEqual(signed);
		await guard.getByRole("button", { name: "Save and continue" }).click();
		await guard.waitFor({ state: "detached" });
		expect(await value("select remarks from checklist where id = ?", [first.id])).toBe(advice);
		await expect.poll(marks).toEqual(["", ""]);
		await fail("Do not keep this edit");
		await guard.getByRole("button", { name: "Discard changes" }).click();
		await page().getByRole("alertdialog").getByRole("button", { name: "Discard changes" }).click();
		await guard.waitFor({ state: "detached" });
		expect(await field.inputValue()).toBe(advice);
	});

	test("the dated rejection in the arrival briefing opens its earlier order", async () => {
		const [prior] = await rows<{ id: number; number: string; serial: string }>(
			`select r.id, o.number, e.serial_number as serial from checklist_result r
			 join checklist c on c.id=r.checklist_id join equipment e on e.id=c.equipment_id
			 join "order" o on o.id=c.order_id join order_unit u on u.equipment_id=e.id
			 where u.order_id=? and c.status='completed' and o.status in ('completed','invoiced')
			 order by c.completed_at desc, c.id desc, r.position limit 1`,
			[job.id],
		);
		await rows(`update "order" set planning_remarks=null where id=?`, [job.id]);
		await rows("update checklist_result set result='nok', remark='Loose guide rail' where id=?", [
			prior.id,
		]);
		await app.go(`/my/${job.number}`);
		const summary = page().locator("[data-arrival]");
		const link = summary.getByRole("link", { name: /Rejected on/ });
		expect(await link.innerText()).toContain(prior.serial);
		expect(await link.innerText()).toContain("Loose guide rail");
		expect(await summary.locator(":scope > *").count()).toBeLessThanOrEqual(3);
		await link.click();
		await page().waitForURL(`**/my/${job.number}/earlier/${prior.number}`);
		await page().getByText("Loose guide rail", { exact: true }).waitFor();
		expect(await fitsWidth(page())).toBe(true);
	});

	test("a previous finding links to its point and only offers text after today's rejection", async () => {
		const [first] = await checklistsOfOrder(job.id);
		const [a] = await resultsOf(first.id);
		const former = "Wear on the upper roller";
		await rows(
			`update checklist_result set result='nok', remark=? where id=(
			 select r.id from checklist_result r join checklist c on r.checklist_id=c.id
			 join "order" o on o.id=c.order_id
			 where c.equipment_id=? and c.status='completed' and o.status in ('completed','invoiced')
			 and r.template_item_id=(select template_item_id from checklist_result where id=?)
			 order by c.completed_at desc limit 1)`,
			[former, first.equipment_id, a.id],
		);
		await app.go(`/my/${job.number}`);
		const current = point(first.serial_number, a.text);
		const history = current.locator("[data-earlier-finding]");
		await history.getByText(former).waitFor();
		expect(await history.innerText()).toContain("Rejected");
		const copy = current.getByRole("button", { name: "Use previous text" });
		expect(await copy.count()).toBe(0);
		const progress = page().locator("[data-visit-progress]");
		if (!(await progress.isVisible())) await page().locator("#complete summary").click();
		const item = progress.locator(`[data-visit-section="checklist-${first.id}"]`);
		await item.getByRole("button", { name: `Previous finding · ${a.text}` }).click();
		await expect.poll(() => current.locator(":focus").count()).toBe(1);
		expect((await resultsOf(first.id))[0]).toMatchObject({ result: null, remark: null });
		await current.getByRole("button", { name: "Reject" }).click();
		await item.locator("[data-visit-warning]").waitFor();
		await copy.waitFor();
		const unchanged = async () => ({
			lines: await rows("select * from order_line where order_id=?", [job.id]),
			grade: await rows("select * from condition_point_defect where checklist_point_id=?", [a.id]),
		});
		const before = await unchanged();
		await copy.click();
		await expect.poll(async () => (await resultsOf(first.id))[0].remark).toBe(former);
		await item.locator("[data-visit-warning]").waitFor({ state: "detached" });
		expect(await unchanged()).toEqual(before);
		expect((await checklistsOfOrder(job.id))[0].status).toBe("draft");
		await app.go(`/my/${job.number}`);
		await current.getByRole("textbox").waitFor();
		expect(await current.getByRole("textbox").inputValue()).toBe(former);
		expect(await copy.count()).toBe(0);
	});

	test("a rejected point opens an editable follow-up for that unit and cancel discards it", async () => {
		const [first] = await checklistsOfOrder(job.id);
		const [pointOnDoor] = await resultsOf(first.id);
		const rejected = point(first.serial_number, pointOnDoor.text);
		const trigger = rejected.getByRole("button", { name: "Add follow-up work" });
		const component = await value<number>(
			`insert into component(organization_id,equipment_id,number,name,material_id,position)
			 select organization_id,?,'OC-FOLLOW','Roller',id,-1 from material where organization_id=? limit 1 returning id`,
			[first.equipment_id, shltr.id],
		);
		await rows(
			`insert into component_checkpoint(organization_id,component_id,template_item_id)
			select organization_id,?,template_item_id from checklist_result where id=?`,
			[component, pointOnDoor.id],
		);
		await rejected.getByRole("link", { name: /Add a photo for/ }).click();
		const upload = page().locator("[data-add-photos]").first();
		await expect
			.poll(() => upload.getByLabel("Checklist point", { exact: true }).inputValue())
			.toBe(String(pointOnDoor.id));
		await upload.locator('input[type="file"]').setInputFiles({
			name: "roller.png",
			mimeType: "image/png",
			buffer: Buffer.from(
				"iVBORw0KGgoAAAANSUhEUgAAAAgAAAAECAIAAAA8r+mnAAAAEUlEQVR4nGM4EaCBFTFQTwIA5M0oATp8j7wAAAAASUVORK5CYII=",
				"base64",
			),
		});
		await upload.getByRole("button", { name: "Remove photo 1" }).waitFor();
		await upload.getByRole("button", { name: "Upload photos" }).click();
		await app.toast("Photos added");
		const dialog = page().getByRole("dialog");
		const description = dialog.getByLabel("Description");
		const count = () =>
			value("select count(*) from order_request where organization_id=? and via='field'", [
				shltr.id,
			]);
		const before = await count();
		await page().route(
			(url) => isRemote(url.href, "getFollowUpOptions"),
			(route) => route.abort("failed"),
			{ times: 1 },
		);
		const retry = dialog.getByRole("button", { name: "Try again" });
		await app.expectingErrors(async () => {
			await trigger.click();
			await retry.waitFor();
		});
		expect(await description.inputValue()).toContain("Wear on the upper roller");
		expect(await dialog.getByLabel("Type", { exact: true }).inputValue()).toBe("repair");
		expect(await dialog.innerText()).toContain(first.serial_number);
		expect(await fitsWidth(page())).toBe(true);
		await description.fill("Discard this text");
		const manual = dialog.getByLabel("Estimate (minutes)", { exact: true });
		await manual.fill("60");
		await retry.click();
		await retry.waitFor({ state: "detached", timeout: 5000 });
		expect(await manual.inputValue()).toBe("60");
		await manual.fill("");
		expect(await manual.inputValue()).toBe("");
		expect(await description.inputValue()).toBe("Discard this text");
		await dialog.getByRole("button", { name: "Cancel" }).click();
		await dialog.waitFor({ state: "hidden" });
		expect(await count()).toBe(before);
		await trigger.click();
		expect(await description.inputValue()).toContain("Wear on the upper roller");
		await description.fill("Repair the roller after inspection");
		const estimate = dialog.getByLabel("Estimate (minutes)", { exact: true });
		await estimate.fill("75");
		const priority = dialog.getByLabel("Proposed priority", { exact: true });
		expect(await priority.inputValue()).toBe("");
		await priority.selectOption("high");
		const materials = dialog.getByRole("group", { name: "Parts to bring" });
		const selectedPart = materials.getByRole("checkbox").first();
		await selectedPart.check();
		const selectedPhoto = dialog.locator("[data-follow-photo] input").first();
		await selectedPhoto.check();
		const partId = Number(await selectedPart.inputValue());
		const photoId = Number(await selectedPhoto.inputValue());
		const save = dialog.getByRole("button", { name: "Save", exact: true });
		await page().route(
			(url) => isRemote(url.href, "followUp"),
			async (route) => {
				await route.fetch();
				await route.abort("failed");
			},
			{ times: 1 },
		);
		await app.expectingErrors(async () => {
			await save.click();
			await expect.poll(count).toBe(Number(before) + 1);
			await expect.poll(() => save.isEnabled()).toBe(true);
		});
		expect(await description.inputValue()).toBe("Repair the roller after inspection");
		expect(await estimate.inputValue()).toBe("75");
		expect(await priority.inputValue()).toBe("high");
		await save.click();
		await dialog.waitFor({ state: "hidden" });
		expect(await count()).toBe(Number(before) + 1);
		const evidence = await value<string>(
			`select r.follow_up from order_request r join "order" o on o.id=r.order_id
			where o.description=? and o.organization_id=?`,
			["Repair the roller after inspection", shltr.id],
		);
		expect(JSON.parse(evidence)).toMatchObject({
			estimatedMinutes: 75,
			photoIds: [photoId],
			parts: [{ id: partId }],
		});
		expect(
			await rows(
				`select u.equipment_id from order_unit u join "order" o on o.id=u.order_id where o.description=? and o.organization_id=?`,
				["Repair the roller after inspection", shltr.id],
			),
		).toEqual([{ equipment_id: first.equipment_id }]);
	});

	test("each answer is saved as it's given, and is still there after a reload", async () => {
		const [first] = await checklistsOfOrder(job.id);
		const [a, b] = await resultsOf(first.id);
		await point(first.serial_number, a.text).getByRole("button", { name: "Reject" }).click();
		await point(first.serial_number, b.text).getByRole("button", { name: "OK" }).click();
		const remark = point(first.serial_number, a.text).getByRole("textbox");
		await remark.fill("Draadbreuk zichtbaar bij trommel — kabelset meenemen.");
		await remark.blur();
		await expect
			.poll(async () => (await resultsOf(first.id)).slice(0, 2).map((p) => [p.result, p.remark]))
			.toEqual([
				["nok", "Draadbreuk zichtbaar bij trommel — kabelset meenemen."],
				["ok", null],
			]);
		// A correction must not hide a remark that the customer will still see.
		const changed = point(first.serial_number, a.text);
		await changed.getByRole("button", { name: "OK", exact: true }).click();
		await remark.waitFor();
		expect(await remark.inputValue()).toContain("Draadbreuk");
		await remark.fill("");
		await remark.fill("Draadbreuk zichtbaar bij trommel — kabelset meenemen.");
		await remark.blur();
		await changed.getByRole("button", { name: "Reject" }).click();
		await page().locator("#complete [data-visit-edit]").waitFor({ state: "detached" });
		await card(first.serial_number).getByText("2/").waitFor();

		await app.go(`/my/${job.number}`);
		const rejected = point(first.serial_number, a.text).getByRole("button", { name: "Reject" });
		await rejected.waitFor();
		expect(await rejected.getAttribute("aria-pressed")).toBe("true");
		expect(await point(first.serial_number, a.text).getByRole("textbox").inputValue()).toBe(
			"Draadbreuk zichtbaar bij trommel — kabelset meenemen.",
		);
	});

	test("the order and a checklist complete only once every point is answered, a rejection saying what's wrong", async () => {
		const checklists = await checklistsOfOrder(job.id);
		const [first] = checklists;
		const points = await resultsOf(first.id);
		const progress = page().locator("[data-visit-progress]");
		if (!(await progress.isVisible())) await page().locator("#complete summary").click();
		await progress.waitFor();
		expect(await progress.locator("[data-visit-section]").count()).toBe(checklists.length);
		expect(await page().locator("#complete canvas").count()).toBe(2);
		const next = progress.locator(`[data-visit-section="checklist-${first.id}"] button`).first();
		expect(await next.innerText()).toContain(first.serial_number);
		await next.click();
		const missing = points.find((point) => !point.result)!;
		await expect
			.poll(() => point(first.serial_number, missing.text).locator(":focus").count())
			.toBe(1);
		for (const each of points.slice(0, -1)) {
			if (each.result) continue;
			await point(first.serial_number, each.text).getByRole("button", { name: "OK" }).click();
		}
		const last = points.at(-1)!;
		// A rejection without a remark keeps it open.
		await point(first.serial_number, last.text).getByRole("button", { name: "Reject" }).click();
		const warning = next.locator("[data-visit-warning]");
		await warning.waitFor();
		expect(await warning.innerText()).toContain("1 rejection needs a reason");
		expect(await progress.locator("[data-visit-warning]").count()).toBe(1);
		await next.click();
		await expect
			.poll(() =>
				point(first.serial_number, last.text)
					.getByRole("textbox")
					.evaluate((field) => field === document.activeElement),
			)
			.toBe(true);
		await card(first.serial_number).getByRole("button", { name: "Complete checklist" }).click();
		await card(first.serial_number)
			.getByText("1 rejected point doesn't say what's wrong.")
			.waitFor();
		expect((await checklistsOfOrder(job.id))[0].status).toBe("draft");
		await point(first.serial_number, last.text).getByRole("textbox").fill("Pin missing");
		await warning.waitFor({ state: "detached" });
		await point(first.serial_number, last.text).getByRole("button", { name: "OK" }).click();

		for (const checklist of checklists) {
			for (const each of await resultsOf(checklist.id)) {
				if (each.result) continue;
				await point(checklist.serial_number, each.text).getByRole("button", { name: "OK" }).click();
			}
			await card(checklist.serial_number)
				.getByRole("button", { name: "Complete checklist" })
				.click();
			await card(checklist.serial_number).locator("[data-outcome]").waitFor();
		}
		// Both pads appear only after every checklist is complete.
		await progress.waitFor({ state: "hidden" });
		await expect.poll(() => page().locator("#complete canvas").count()).toBe(2);
		expect(await card(first.serial_number).locator("[data-outcome]").innerText()).toBe(
			"1 rejected",
		);
		// What was found, to read: the rejection and what's wrong.
		expect(await card(first.serial_number).innerText()).toContain(
			"Draadbreuk zichtbaar bij trommel — kabelset meenemen.",
		);
	});

	test("then the order completes with Lev's signature and the customer's", async () => {
		await app.go(`/my/${job.number}`);
		await sign(page(), page().getByLabel("Engineer's signature"));
		await page().getByLabel("Signed by").fill("M. Verhoeven");
		await sign(page(), page().getByLabel("Signature", { exact: true }));
		// An invalid email address does not require either person to sign again.
		const recipients = page().getByLabel("Other email addresses, separated by commas");
		await recipients.fill("invalid");
		await app.submit(page().getByRole("button", { name: "Complete job" }));
		expect((await app.issues()).length).toBeGreaterThan(0);
		expect(await recipients.inputValue()).toBe("invalid");
		expect(await page().getByLabel("Signed by").inputValue()).toBe("M. Verhoeven");
		expect(
			await page()
				.locator("[data-signature] input[type=hidden]")
				.evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value)),
		).toEqual([expect.stringMatching(/^data:image/), expect.stringMatching(/^data:image/)]);
		await recipients.fill("");
		await page().getByRole("button", { name: "Complete job" }).click();
		await app.toast("Job completed");
		expect(await value(`select status from "order" where id = ?`, [job.id])).toBe("completed");
		const [signoff] = await rows<{
			signer_name: string;
			signature: string;
			engineer_name: string;
			engineer_signature: string;
		}>(
			`select signer_name, signature, engineer_name, engineer_signature from order_signoff
			 where order_id = ?`,
			[job.id],
		);
		expect(signoff).toMatchObject({ signer_name: "M. Verhoeven", engineer_name: "Lev Hoekstra" });
		expect(signoff.signature).toMatch(/^data:image\/png;base64,/);
		expect(signoff.engineer_signature).toMatch(/^data:image\/png;base64,/);
		await page().getByText("Engineer: Lev Hoekstra").waitFor();
	});

	test("the office prints the work order, with every checklist and both signatures", async () => {
		const { page: office } = await signedInPage(app, users.shltrPlanner);
		try {
			await office.goto(`${baseURL}/orders/${job.number}`);
			await hydrated(office);
			await office
				.locator("[data-order-checklists]")
				.getByRole("link", { name: "Work order" })
				.click();
			await office.waitForURL((url) => url.pathname === `/checklists/work-orders/${job.number}`);
			const workOrder = office.locator(`[data-work-order="${job.number}"]`);
			await workOrder.waitFor();
			const checklists = await checklistsOfOrder(job.id);
			expect(await workOrder.locator("section[data-checklist]").count()).toBe(checklists.length);
			for (const who of ["engineer", "customer"]) {
				const src = await workOrder.locator(`[data-signature="${who}"] img`).getAttribute("src");
				expect(src, who).toMatch(/^data:image\/png;base64,/);
			}
			const text = await workOrder.innerText();
			expect(text).toContain("Lev Hoekstra");
			expect(text).toContain("M. Verhoeven");
			expect(text).toContain("Draadbreuk zichtbaar bij trommel — kabelset meenemen.");
			// On paper: the work order alone, without the app's sidebar and header.
			await office.emulateMedia({ media: "print" });
			expect(await office.locator('[data-slot="app-header"]').isVisible()).toBe(false);
			expect(await office.getByRole("button", { name: "Print" }).isVisible()).toBe(false);
			expect(await workOrder.isVisible()).toBe(true);
			expect(await printedSheet(office)).toEqual({ width: 210, height: 297 });
		} finally {
			await office.context().close();
		}
	});
});
