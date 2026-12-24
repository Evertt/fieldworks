/** Choosing a new password: by a mailed link, and on the account page. */
import { beforeEach, expect, test, vi } from "vite-plus/test";

import { auth } from "#lib/server/auth/index.ts";
import type { Mail } from "#lib/server/mail/index.ts";
import { changePassword, getAccount, renameAccount } from "#routes/account/account.remote.ts";
import { login } from "#routes/login/login.remote.ts";
import { askForPassword, choosePassword } from "#routes/password/password.remote.ts";
import {
	as,
	call,
	data,
	north,
	signedOut,
	submit,
	value,
	rows,
} from "#unit/lib/server/harness/index.ts";
import { inRequest } from "#unit/lib/server/harness/request.ts";

const tasks = vi.hoisted(() => [] as Promise<void>[]);
vi.mock("#lib/server/auth/reset-mail.ts", async (importOriginal) => {
	const original = await importOriginal<typeof import("#lib/server/auth/reset-mail.ts")>();
	return {
		queueReset: (...args: Parameters<typeof original.queueReset>) => {
			const job = original.queueReset(...args);
			tasks.push(job);
			return job;
		},
	};
});
const drain = () => Promise.all(tasks.splice(0));
const deliver = vi.hoisted(() => vi.fn());
const sent = vi.hoisted(() => [] as Mail[]);
vi.mock("#lib/server/mail/send.ts", () => ({
	sendMail: async (mail: Mail) => {
		await deliver();
		sent.push(mail);
	},
}));
beforeEach(() => {
	sent.length = 0;
	deliver.mockReset();
});

const who = north.member;
const token = (mail: Mail) =>
	new URLSearchParams(new URL(/https?:\S+/.exec(mail.text)![0]).hash.slice(1)).get("token")!;
const start = (email: string) => signedOut(() => submit(askForPassword, { email }));
const ask = async (email: string) => {
	const response = await start(email);
	await drain();
	return response;
};
const choose = (given: string, _password: string, _confirm = _password) =>
	signedOut(() => submit(choosePassword, { token: given, _password, _confirm }));
const canSignIn = async (_password: string) =>
	!(
		"issues" in ((await signedOut(() => submit(login, { email: who.email, _password }))) as object)
	);
const sessions = () =>
	value<number>(
		"select count(*) from session where user_id = (select id from user where email = ?)",
		[who.email],
	);

test("a mailed link sets a new password once, and signs out everywhere", async () => {
	expect(await ask(who.email)).toMatchObject({ data: { email: who.email } });
	expect(sent).toHaveLength(1);
	expect(sent[0].to).toBe(who.email);
	const link = token(sent[0]);
	expect(await choose(link, "short")).toHaveProperty("issues");
	expect(await choose(link, "a new password", "another one")).toHaveProperty("issues");
	expect(await choose(link, "a new password")).toMatchObject({ data: { done: true } });
	expect(await sessions()).toBe(0);
	expect(await canSignIn("a new password")).toBe(true);
	expect(await choose(link, "once more, please")).toHaveProperty("issues");
	expect(await canSignIn("once more, please")).toBe(false);
});

test("an unknown address gets the same answer and no mail, and a known one a few at most", async () => {
	expect(await ask("nobody@example.com")).toMatchObject({
		data: { email: "nobody@example.com" },
	});
	expect(sent).toHaveLength(0);
	await Promise.all(Array.from({ length: 5 }, () => start(north.owner.email)));
	await drain();
	expect(sent).toHaveLength(3);
	expect(await choose("made-up", "a new password")).toHaveProperty("issues");
});

test("an account is its user's alone", async () => {
	expect((await signedOut(() => call(getAccount))).status).toBe(401);
	await as(north.engineer, async () => {
		expect(await submit(renameAccount, { name: " " })).toHaveProperty("issues");
		expect((await data(getAccount)).email).toBe(north.engineer.email);
		expect(
			await submit(changePassword, {
				_current: "not this one",
				_password: "a new password",
				_confirm: "a new password",
			}),
		).toHaveProperty("issues");
	});
});

test("the public answer does not wait for delivery, and failed delivery is private", async () => {
	const pending = Promise.withResolvers<void>();
	deliver.mockImplementationOnce(() => pending.promise);
	const log = vi.spyOn(console, "error").mockImplementation(() => {});
	try {
		const answer = await start(north.engineer.email);
		expect(answer).toMatchObject({ data: { email: north.engineer.email } });
		await vi.waitFor(() => expect(deliver).toHaveBeenCalled());
		pending.reject(Error("private transport detail"));
		await drain();
		expect(log).toHaveBeenCalledWith("Password reset delivery failed");
		expect(JSON.stringify(log.mock.calls)).not.toContain("private transport detail");
	} finally {
		pending.resolve();
		log.mockRestore();
	}
});

test("changing a password keeps the current cookie signed in, retires other sessions and outstanding links", async () => {
	const sessions = () =>
		value<number>(
			"select count(*) from session where user_id=(select id from user where email=?)",
			[north.admin.email],
		);
	await as(north.admin, () => data(getAccount));
	await ask(north.admin.email);
	const link = token(sent[0]);
	expect(new URL(/https?:\S+/.exec(sent[0].text)![0]).search).toBe("");
	expect(
		await signedOut(() =>
			submit(choosePassword, {
				_token: link,
				_password: "initial passphrase",
				_confirm: "initial passphrase",
			}),
		),
	).toMatchObject({ data: { done: true } });
	await ask(north.admin.email);
	const other = token(sent[1]);
	await signedOut(() =>
		submit(login, { email: north.admin.email, _password: "initial passphrase" }),
	);
	await as(north.admin, async () => {
		await submit(login, { email: north.admin.email, _password: "initial passphrase" });
		expect(await sessions()).toBe(2);
		const current = () =>
			inRequest("GET", {}, (e) => auth.api.getSession({ headers: e.request.headers }));
		const before = await current();
		expect(before?.user.email).toBe(north.admin.email);
		// An older membership would otherwise become active when the session is rotated.
		await rows(
			`insert into member(id,organization_id,user_id,role,created_at)
 values('old-membership','org-south',?,'member',0)`,
			[before!.user.id],
		);
		expect(
			await submit(changePassword, {
				_current: "initial passphrase",
				_password: "updated passphrase",
				_confirm: "updated passphrase",
			}),
		).toMatchObject({ status: 200 });
		const after = await current();
		expect(after?.user.email).toBe(north.admin.email);
		expect(after?.session.id).not.toBe(before?.session.id);
		expect(after?.session.activeOrganizationId).toBe(before?.session.activeOrganizationId);
		expect(await sessions()).toBe(1);
	});
	expect(await choose(other, "unused passphrase")).toHaveProperty("issues");
	await ask(north.admin.email);
	await ask(north.admin.email);
	expect(sent).toHaveLength(3);
});
