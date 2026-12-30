import { expect, test, vi } from "vite-plus/test";

import { resendSigned } from "#lib/orders/detail/resend.remote.ts";
import { getOrder } from "#lib/orders/remotes.ts";
import type { Mail } from "#lib/server/mail/index.ts";
import { completeWork } from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import { as, data, north, rows, submit, value } from "#unit/lib/server/harness/index.ts";
import { drawn } from "#unit/signature.test-support.ts";
/** The version of order `id` that the office's page shows. */
const shownVersion = async (id: number | string) => {
	const number = await value<string>('select number from "order" where id = ?', [id]);
	return String((await as(north.member, () => data(getOrder, number))).order.version);
};
const sent = vi.hoisted(() => [] as Mail[]);
const failing = vi.hoisted(() => new Set<string>());
vi.mock("#lib/server/mail/send.ts", () => ({
	sendMail: async (mail: Mail) => {
		sent.push(mail);
		return !failing.has(mail.to);
	},
}));
test("the work order goes as a PDF, separately, once per address, and can be requested again by the office", async () => {
	const erik = north.engineer;
	const mine = await value<number>(
		"select engineer.id from engineer join user on user.id=engineer.user_id where engineer.organization_id='org-north' and user.email=?",
		[erik.email],
	);
	const southern = {
		id: await value<number>('select id from "order" where organization_id = ?', ["org-south"]),
	};
	const [job] = await rows<{ id: number; number: string; customerId: number }>(
		'select id, number, customer_id as customerId from "order" where engineer_id = ? and status = ? limit 1',
		[mine, "in_progress"],
	);
	const id = String(job.id);
	const recipients = "extra@example.org, EXTRA@example.org";
	expect(
		(
			await as(erik, () =>
				submit(completeWork, {
					id,
					signerName: "Robin",
					signature: drawn,
					engineerSignature: drawn,
					customerId: String(job.customerId),
					mailCustomer: true,
					recipients,
				}),
			)
		).status,
	).toBe(200);
	expect(sent.filter((mail) => mail.to === "extra@example.org")).toHaveLength(1);
	expect(sent.find((mail) => mail.to === "extra@example.org")?.text).toContain(
		"/portal/orders/" + job.number,
	);
	const attached = sent.find((mail) => mail.to === "extra@example.org")?.attachments;
	expect(attached).toEqual([
		{ filename: `${job.number}.pdf`, contentType: "application/pdf", content: expect.anything() },
	]);
	expect(Buffer.from(attached![0].content).subarray(0, 5).toString()).toBe("%PDF-");
	const resend = async () => {
		const version = await shownVersion(id);
		return as(north.member, () => submit(resendSigned, { id, version, recipients }));
	};
	expect(await resend()).toMatchObject({ status: 200, data: true });
	expect(
		(
			await as(north.member, () =>
				submit(resendSigned, { id: String(southern.id), version: "0", recipients }),
			)
		).status,
	).toBe(404);
	expect(sent.filter((mail) => mail.to === "extra@example.org")).toHaveLength(2);
	// Whoever sends it hears that it didn't reach everyone.
	failing.add("extra@example.org");
	expect(await resend()).toMatchObject({ status: 200, data: false });
});

test("the engineer hears that the signed work order wasn't mailed, and the job is completed", async () => {
	const [job] = await rows<{ id: number }>(
		`select o.id from "order" o join engineer e on e.id = o.engineer_id join user u on u.id = e.user_id
		 where o.organization_id = 'org-north' and u.email = ? and o.status = 'scheduled' limit 1`,
		[north.engineer.email],
	);
	await rows(`update "order" set status = 'in_progress' where id = ?`, [job.id]);
	failing.add("lost@example.org");
	const answer = await as(north.engineer, () =>
		submit(completeWork, {
			id: String(job.id),
			signerName: "Robin",
			signature: drawn,
			engineerSignature: drawn,
			recipients: "lost@example.org",
		}),
	);
	expect(answer).toMatchObject({ status: 200, data: false });
	expect(await value('select status from "order" where id = ?', [job.id])).toBe("completed");
});

test("the office mails the work order of an order it completed itself, but not of an open one", async () => {
	const [open] = await rows<{ id: number }>(
		`select id from "order" where organization_id = 'org-north' and status = 'scheduled' limit 1`,
	);
	const send = async () => {
		const version = await shownVersion(open.id);
		return as(north.member, () =>
			submit(resendSigned, { id: String(open.id), version, recipients: "unsigned@example.org" }),
		);
	};
	expect((await send()).status).toBe(400);
	await rows(`update "order" set status = 'completed' where id = ?`, [open.id]);
	expect(await send()).toMatchObject({ status: 200, data: true });
	expect(sent.filter((mail) => mail.to === "unsigned@example.org")).toHaveLength(1);
});

test("nothing goes to an address the sender didn't see, or of an order that changed since", async () => {
	const [done] = await rows<{ id: number; email: string }>(
		`select o.id, c.email from "order" o join customer c on c.id = o.customer_id
		 where o.organization_id = 'org-north' and o.status = 'completed' and c.email <> '' limit 1`,
	);
	const before = sent.length;
	const send = (version: string, address: string) =>
		as(north.member, () =>
			submit(resendSigned, { id: String(done.id), version, address, mailCustomer: true }),
		);
	const version = await shownVersion(done.id);
	expect((await send(version, "someone@else.example")).status).not.toBe(200);
	expect((await send("0", done.email)).status).not.toBe(200);
	expect(sent).toHaveLength(before);
	expect(await send(version, done.email)).toMatchObject({ status: 200, data: true });
	expect(sent.at(-1)?.to).toBe(done.email.toLowerCase());
});

/** An order of the engineer's that is under way. */
async function underWay() {
	const [job] = await rows<{ id: number; number: string; customerId: number }>(
		`select o.id, o.number, o.customer_id as customerId from "order" o join engineer e on e.id = o.engineer_id
		 join user u on u.id = e.user_id where o.organization_id = 'org-north' and u.email = ?
		 and o.status in ('scheduled', 'in_progress') order by o.id desc limit 1`,
		[north.engineer.email],
	);
	await rows(`update "order" set status = 'in_progress' where id = ?`, [job.id]);
	return job;
}

test("a job that became another customer's isn't completed with what was filled in for the first", async () => {
	const job = await underWay();
	const complete = (customerId: number, recipients = "first@example.org") =>
		as(north.engineer, () =>
			submit(completeWork, {
				id: String(job.id),
				customerId: String(customerId),
				signerName: "Robin",
				signature: drawn,
				engineerSignature: drawn,
				recipients,
			}),
		);
	expect((await complete(job.customerId + 1)).status).not.toBe(200);
	// Also when nothing is mailed: they signed for another customer's order.
	expect((await complete(job.customerId + 1, "")).status).not.toBe(200);
	expect(sent.filter((mail) => mail.to === "first@example.org")).toHaveLength(0);
	expect(await value('select status from "order" where id = ?', [job.id])).toBe("in_progress");
	expect(await complete(job.customerId)).toMatchObject({ status: 200 });
	expect(sent.find((mail) => mail.to === "first@example.org")?.attachments).toHaveLength(1);
});

test("an app from before the attachment still sends only the link", async () => {
	const job = await underWay();
	const answer = await as(north.engineer, () =>
		submit(completeWork, {
			id: String(job.id),
			signerName: "Robin",
			signature: drawn,
			engineerSignature: drawn,
			recipients: "old@example.org",
		}),
	);
	expect(answer).toMatchObject({ status: 200, data: true });
	const mail = sent.find((one) => one.to === "old@example.org")!;
	expect(mail.attachments).toBeUndefined();
	expect(mail.text).toContain("/portal/orders/" + job.number);
});
