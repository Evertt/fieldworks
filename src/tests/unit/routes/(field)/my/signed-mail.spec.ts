import { expect, test, vi } from "vite-plus/test";

import { resendSigned } from "#lib/orders/detail/resend.remote.ts";
import type { Mail } from "#lib/server/mail/index.ts";
import { completeWork } from "#routes/(field)/my/portal.remote.ts";
import { as, north, rows, submit, value } from "#unit/lib/server/harness/index.ts";
import { drawn } from "#unit/signature.test-support.ts";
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
	const [job] = await rows<{ id: number; number: string }>(
		'select id, number from "order" where engineer_id = ? and status = ? limit 1',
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
	const resend = () => as(north.member, () => submit(resendSigned, { id, recipients }));
	expect(await resend()).toMatchObject({ status: 200, data: true });
	expect(
		(await as(north.member, () => submit(resendSigned, { id: String(southern.id), recipients })))
			.status,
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
	const send = () =>
		as(north.member, () =>
			submit(resendSigned, { id: String(open.id), recipients: "unsigned@example.org" }),
		);
	expect((await send()).status).toBe(400);
	await rows(`update "order" set status = 'completed' where id = ?`, [open.id]);
	expect(await send()).toMatchObject({ status: 200, data: true });
	expect(sent.filter((mail) => mail.to === "unsigned@example.org")).toHaveLength(1);
});
