import { and, eq } from "drizzle-orm";
import { beforeEach, expect, test, vi } from "vite-plus/test";

import { db } from "#lib/server/db/index.ts";
import { customer } from "#lib/server/db/schema.ts";
import { deliverMail, mailAfterCommit } from "#lib/server/mail/index.ts";
import { organizationId, value } from "#unit/lib/server/harness/index.ts";

const send = vi.hoisted(() => vi.fn());
vi.mock("#lib/server/mail/send.ts", () => ({ sendMail: send }));

const mail = { to: "new@example.com", subject: "Hello", text: "Hi" };
const other = { ...mail, to: "other@example.com" };

beforeEach(() => {
	send.mockReset().mockResolvedValue(true);
	vi.spyOn(console, "error")
		.mockReset()
		.mockImplementation(() => {});
});

test("a mail that failed, or had no server to go through, is answered and never thrown", async () => {
	expect(await deliverMail(mail)).toBe(true);
	send.mockResolvedValueOnce(false);
	expect(await deliverMail(mail)).toBe(false);
	expect(console.error).not.toHaveBeenCalled();
	send.mockRejectedValueOnce(new Error("offline"));
	expect(await deliverMail(mail)).toBe(false);
	expect(console.error).toHaveBeenCalledOnce();
});

test("goes out once the outermost transaction has committed, and says so there", async () => {
	const delivered = await db.transaction(async (tx) => {
		const inner = await tx.transaction(async () => mailAfterCommit([mail]));
		expect(send).not.toHaveBeenCalled();
		expect(() => inner()).toThrow("before the commit");
		return inner;
	});
	expect(send).toHaveBeenCalledExactlyOnceWith(mail);
	expect(delivered()).toBe(true);
});

test("one of several that fails doesn't keep the others, and isn't called delivered", async () => {
	send.mockRejectedValueOnce(new Error("offline"));
	const delivered = await db.transaction(async () => mailAfterCommit([mail, other]));
	expect(send.mock.calls).toEqual([[mail], [other]]);
	expect(delivered()).toBe(false);
});

test("nothing goes out if the transaction rolls back", async () => {
	await expect(
		db.transaction(async () => {
			mailAfterCommit([mail]);
			throw new Error("refused");
		}),
	).rejects.toThrow("refused");
	expect(send).not.toHaveBeenCalled();
});

test("a mail made after the commit reads the saved change, and one that can't be made isn't sent", async () => {
	const north = organizationId("north");
	const id = await value<number>("select min(id) from customer where organization_id = ?", [north]);
	const renamed = and(eq(customer.id, id), eq(customer.organizationId, north));
	const delivered = await db.transaction(async (tx) => {
		await tx.update(customer).set({ name: "Renamed" }).where(renamed);
		return mailAfterCommit(async () => [
			{ ...mail, subject: await value<string>("select name from customer where id = ?", [id]) },
		]);
	});
	expect(delivered()).toBe(true);
	expect(send).toHaveBeenCalledExactlyOnceWith({ ...mail, subject: "Renamed" });

	const broken = await db.transaction(async () =>
		mailAfterCommit(async () => {
			throw new Error("gone");
		}),
	);
	expect(broken()).toBe(false);
});
