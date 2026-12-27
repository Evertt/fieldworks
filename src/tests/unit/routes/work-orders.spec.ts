import { isHttpError } from "@sveltejs/kit";
import { beforeAll, describe, expect, test, vi } from "vite-plus/test";

import { getVisitReview } from "#routes/(field)/my/portal.remote.ts";
import { GET } from "#routes/work-orders/[id]/+server.ts";
import type { Actor } from "#unit/lib/server/harness/actors.ts";
import { as, call, data, north, rows, south } from "#unit/lib/server/harness/index.ts";
import { pdfTexts } from "#unit/pdf.test-support.ts";
import { drawn } from "#unit/signature.test-support.ts";

interface Job {
	id: number;
	number: string;
	customerId: number;
}

/** What `actor` gets at `/work-orders/<id>`: the PDF's texts, or the status of the refusal. */
const opened = (actor: Actor, id: number | string) =>
	as(actor, async () => {
		try {
			const get = GET as (event: { params: { id: string } }) => Promise<Response>;
			const response = await get({ params: { id: String(id) } });
			const bytes = new Uint8Array(await response.arrayBuffer());
			return {
				type: response.headers.get("content-type"),
				file: response.headers.get("content-disposition"),
				text: pdfTexts(bytes).join(" "),
			};
		} catch (thrown) {
			if (isHttpError(thrown)) return thrown.status;
			throw thrown;
		}
	});

let job: Job;
let other: Job;

beforeAll(async () => {
	const jobs = await rows<Job>(
		`select o.id, o.number, o.customer_id as customerId from "order" o
		 join engineer e on e.id = o.engineer_id join user u on u.id = e.user_id
		 join order_line l on l.order_id = o.id
		 where o.organization_id = 'org-north' and u.email = ?
		 and exists (select 1 from order_unit where order_id = o.id)
		 group by o.id order by o.id limit 2`,
		[north.engineer.email],
	);
	[job, other] = jobs;
	await rows(`update "order" set status = 'completed', completed_at = 1790000000 where id = ?`, [
		job.id,
	]);
	await rows(`update "order" set status = 'in_progress' where id = ?`, [other.id]);
	await rows(`delete from order_signoff where order_id = ?`, [job.id]);
	await rows(
		`insert into order_signoff (organization_id, order_id, unsigned_reason, engineer_name, engineer_signature, signed_at)
		 values ('org-north', ?, 'Nobody was there', 'Łukasz Nowak', ?, 1790000000)`,
		[job.id, drawn],
	);
});

describe("the engineer's preview of saved work", () => {
	test("is read-only and matches the public facts of the later PDF, without opening it early", async () => {
		const { id, number } = other;
		await rows(
			`update "order" set planning_remarks='PRIVATE DIRECTIONS', customer_remarks='Public advice',
			labor_hours=3.5 where id=?`,
			[id],
		);
		await rows(`delete from order_time where order_id=?`, [id]);
		await rows(
			`insert into order_note (organization_id,order_id,text) values ('org-north',?,'PRIVATE NOTE')`,
			[id],
		);
		await rows(
			`insert into order_photo (organization_id,order_id,position,object_key,content_type,size,created_at,user_id)
			select 'org-north',?,123,'PRIVATE STORAGE KEY','image/jpeg',30,1790000000,id from user where email=?`,
			[id, north.engineer.email],
		);
		const counts = () =>
			rows(`select (select count(*) from activity) as logged,
			(select count(*) from stock_movement) as stock, (select count(*) from order_signoff) as signatures`);
		const before = await counts();
		const read = () => as(north.engineer, () => data(getVisitReview, number));
		const review = await read();
		expect(await read()).toEqual(review);
		expect(await counts()).toEqual(before);
		expect(await opened(north.engineer, id)).toBe(404);
		expect(review.labour).toEqual({ minutes: 210, typed: true });
		const shown = review.public;
		expect(shown.number).toBe(number);
		expect(shown.minutes).toBe(210);
		expect(shown.remarks).toBe("Public advice");
		expect(shown.photos.at(-1)?.addedBy).toBeTruthy();
		expect(JSON.stringify(shown)).not.toMatch(
			/PRIVATE|unitPrice|objectKey|userId|engineerId|accessInstructions|planningRemarks|signature|changeable/,
		);
		expect(shown.parts.length).toBeGreaterThan(0);
		if (!shown.parts.some((part) => part.recordsWork))
			expect(review.blockers).toContainEqual(expect.objectContaining({ section: "result" }));
		await rows(`update "order" set status='completed' where id=?`, [id]);
		try {
			const { text } = (await opened(north.engineer, id)) as { text: string };
			expect(text).toContain("Public advice");
			expect(text).toContain("Photo 1");
			expect(text).toContain("3 hrs 30 mins");
			expect(text).toContain(shown.units[0].serialNumber);
			expect(text).not.toContain("PRIVATE");
		} finally {
			await rows(`update "order" set status='in_progress' where id=?`, [id]);
		}
	});

	test("refuses a customer, a different engineer and another company", async () => {
		expect((await as(north.customer, () => call(getVisitReview, other.number))).status).toBe(403);
		expect((await as(south.engineer, () => call(getVisitReview, other.number))).status).toBe(404);
		const [theirs] = await rows<{ number: string }>(
			`select o.number from "order" o
			join engineer e on e.id=o.engineer_id
			where o.organization_id='org-north' and e.user_id is null
			and not exists (select 1 from order_colleague w where w.order_id=o.id) limit 1`,
		);
		expect((await as(north.engineer, () => call(getVisitReview, theirs.number))).status).toBe(404);
	});
});

describe("an order's work order as a PDF", () => {
	test("has the job, its customer, units, materials without prices, and who signed or why not", async () => {
		const shown = await opened(north.member, job.id);
		expect(shown).toMatchObject({ type: "application/pdf" });
		const { text } = shown as { text: string };
		const [customer] = await rows<{ name: string }>(`select name from customer where id = ?`, [
			job.customerId,
		]);
		const [unit] = await rows<{ serial: string }>(
			`select e.serial_number as serial from order_unit u join equipment e on e.id = u.equipment_id
			 where u.order_id = ? order by u.position limit 1`,
			[job.id],
		);
		const [line] = await rows<{ sku: string }>(
			`select m.sku from order_line l join material m on m.id = l.material_id where l.order_id = ? limit 1`,
			[job.id],
		);
		for (const part of [job.number, customer.name, unit.serial, line.sku, "Lukasz Nowak"]) {
			expect(text).toContain(part);
		}
		expect(text).toContain("Not signed: Nobody was there");
		expect(text).not.toContain("€");
	});

	test("shows a drawn signature of the demos, and says so of one it can't read", async () => {
		const svg = btoa(`<svg viewBox="0 0 300 100"><path d="M10 60 C20 30 30 90 40 60"/></svg>`);
		const sign = (signature: string) =>
			rows("update order_signoff set engineer_signature = ? where order_id = ?", [
				signature,
				job.id,
			]);
		await sign(`data:image/svg+xml;base64,${svg}`);
		expect(((await opened(north.member, job.id)) as { text: string }).text).not.toContain(
			"can’t be shown",
		);
		vi.spyOn(console, "error").mockImplementation(() => {});
		await sign("data:image/png;base64,AAAA");
		const { text } = (await opened(north.member, job.id)) as { text: string };
		expect(text).toContain("Signed, but the signature");
		await sign(drawn);
	});

	test("has the hours entered without visits, and all of a long unit's name and what follows", async () => {
		await rows("delete from order_time where order_id = ?", [job.id]);
		await rows(`update "order" set labor_hours = 3.5 where id = ?`, [job.id]);
		await rows(
			`update equipment set name = ? where id = (select equipment_id from order_unit where order_id = ? order by position limit 1)`,
			[`${"Sectionaaldeur ".repeat(300)}EINDE`, job.id],
		);
		const { text } = (await opened(north.member, job.id)) as { text: string };
		expect(text).toContain("3 hrs 30 mins");
		expect(text).toContain("EINDE");
		expect(text).toContain("Not signed: Nobody was there");
	});

	test("downloads under a name of any script", async () => {
		await rows(`update "order" set number = 'Ż-工单-1' where id = ?`, [job.id]);
		expect(await opened(north.member, job.id)).toMatchObject({
			file: expect.stringContaining(encodeURIComponent("Ż-工单-1.pdf")),
		});
		await rows(`update "order" set number = ? where id = ?`, [job.number, job.id]);
	});

	test("is the engineer's own once it's done", async () => {
		expect(await opened(north.engineer, job.id)).toMatchObject({ type: "application/pdf" });
		expect(await opened(north.engineer, other.id)).toBe(404);
	});

	test("is a 404 for another tenant, and for what isn't an order", async () => {
		expect(await opened(south.member, job.id)).toBe(404);
		expect(await opened(north.member, "1 or 1=1")).toBe(404);
	});

	test("a customer's contact opens their own done orders only", async () => {
		const [contact] = await rows<{ customerId: number }>(
			`select c.customer_id as customerId from portal_contact c join user u on u.id = c.user_id where u.email = ?`,
			[north.customer.email],
		);
		const [mine] = await rows<Job>(
			`select id, number from "order" where organization_id = 'org-north' and customer_id = ? limit 1`,
			[contact.customerId],
		);
		const [theirs] = await rows<Job>(
			`select id from "order" where organization_id = 'org-north' and customer_id <> ? and status = 'completed' limit 1`,
			[contact.customerId],
		);
		await rows(`update "order" set status = 'scheduled' where id = ?`, [mine.id]);
		expect(await opened(north.customer, mine.id)).toBe(404);
		await rows(`update "order" set status = 'completed' where id = ?`, [mine.id]);
		expect(await opened(north.customer, mine.id)).toMatchObject({ type: "application/pdf" });
		expect(await opened(north.customer, theirs.id)).toBe(404);
	});
});
