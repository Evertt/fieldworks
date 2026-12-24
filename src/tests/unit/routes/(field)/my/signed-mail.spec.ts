import { vi, test, expect } from "vite-plus/test";

import { resendSigned } from "#lib/orders/detail/resend.remote.ts";
import type { Mail } from "#lib/server/mail/index.ts";
import { completeWork } from "#routes/(field)/my/portal.remote.ts";
import { as, north, rows, submit, value } from "#unit/lib/server/harness/index.ts";
import { drawn } from "#unit/signature.test-support.ts";
const sent = vi.hoisted(() => [] as Mail[]);
vi.mock("#lib/server/mail/index.ts", async (base) => ({
	...(await base<object>()),
	sendMail: async (mail: Mail) => {
		sent.push(mail);
	},
}));
test("signed links go separately, once per address, and can be requested again by the office", async () => {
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
	expect((await as(north.member, () => submit(resendSigned, { id, recipients }))).status).toBe(200);
	expect(
		(await as(north.member, () => submit(resendSigned, { id: String(southern.id), recipients })))
			.status,
	).toBe(404);
	expect(sent.filter((mail) => mail.to === "extra@example.org")).toHaveLength(2);
});
