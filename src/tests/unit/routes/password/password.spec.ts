/** Choosing a new password: by a mailed link, and on the account page. */
import { beforeEach, expect, test, vi } from "vite-plus/test";

import type { Mail } from "#lib/server/mail/index.ts";
import { changePassword, getAccount, renameAccount } from "#routes/account/account.remote.ts";
import { login } from "#routes/login/login.remote.ts";
import { askForPassword, choosePassword } from "#routes/password/password.remote.ts";
import { as, call, data, north, signedOut, submit, value } from "#unit/lib/server/harness/index.ts";

const sent = vi.hoisted(() => [] as Mail[]);
vi.mock("#lib/server/mail/send.ts", () => ({
	sendMail: async (mail: Mail) => void sent.push(mail),
}));
beforeEach(() => void (sent.length = 0));

const who = north.member;
const token = (mail: Mail) => new URL(/https?:\S+/.exec(mail.text)![0]).searchParams.get("token")!;
const ask = (email: string) => signedOut(() => submit(askForPassword, { email }));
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
	for (let i = 0; i < 5; i++) await ask(north.owner.email);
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
