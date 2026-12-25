/** Adding an organization: who may, and that its owner is mailed the way in. */
import { beforeEach, expect, test, vi } from "vite-plus/test";

import { invitationKey } from "#lib/server/auth/index.ts";
import type { Mail } from "#lib/server/mail/index.ts";
import {
	addOrganization,
	resendOwner,
	getInstallation,
} from "#routes/(ops)/ops/organizations/organizations.remote.ts";
import { getInvitation } from "#routes/invite/[key]/invite.remote.ts";
import {
	as,
	call,
	data,
	north,
	shltr,
	signedOut,
	submit,
	value,
	rows,
} from "#unit/lib/server/harness/index.ts";

const settings = vi.hoisted(() => ({ developers: [] as string[] }));
vi.mock("#lib/server/bug-reports/settings.ts", () => ({ bugReportSettings: settings }));
const delivery = vi.hoisted(() => vi.fn());
const sent = vi.hoisted(() => [] as Mail[]);
vi.mock("#lib/server/mail/send.ts", () => ({
	sendMail: async (mail: Mail) => {
		await delivery();
		sent.push(mail);
	},
}));

const developer = shltr.member;
beforeEach(() => {
	settings.developers = [developer.email.toLowerCase()];
	sent.length = 0;
});

test("only a developer sees the organizations, or adds one", async () => {
	expect((await as(north.owner, () => call(getInstallation))).status).toBe(404);
	expect(
		await as(north.owner, () => submit(addOrganization, { name: "Mine", owner: "me@x.example" })),
	).toMatchObject({ status: 404 });
	expect(sent).toHaveLength(0);
});

test("a new organization's owner is invited by mail, and its short name is its own", async () => {
	for (const owner of ["one@acme.example", "two@acme.example"]) {
		await as(developer, () => submit(addOrganization, { name: "Acmé Service", owner }));
	}
	expect(sent.map(({ to }) => to)).toEqual(["one@acme.example", "two@acme.example"]);
	const key = /\/invite\/([\w.-]+)/.exec(sent[0].text)![1];
	expect(await signedOut(() => data(getInvitation, key))).toMatchObject({
		organization: "Acmé Service",
		state: "pending",
		roles: ["owner"],
		hasAccount: false,
	});
	const added = (await as(developer, () => data(getInstallation))).filter(
		({ name }) => name === "Acmé Service",
	);
	expect(added).toHaveLength(2);
	expect(added.map(({ slug }) => slug)).toContain("acme-service");
	expect(new Set(added.map(({ slug }) => slug)).size).toBe(2);
	expect(added[0]).toMatchObject({ members: 0, orders: 0 });
});

test("mail failure leaves one recoverable organization, resend replaces the invitation", async () => {
	const input = { name: "North Hall", owner: "office@hall.example" };
	delivery.mockRejectedValueOnce(new Error("delivery unavailable"));
	expect(await as(developer, () => submit(addOrganization, input))).toMatchObject({
		status: 200,
		data: { sent: false, owner: input.owner },
	});
	const pending = (await as(developer, () => data(getInstallation))).find(
		(r) => r.name === input.name,
	)!;
	expect(pending.pending?.email).toBe(input.owner);
	const previous = await value<string>("select id from invitation where organization_id=?", [
		pending.id,
	]);
	const form = {
		organizationId: pending.id,
		owner: input.owner,
		expires: String(pending.pending!.expires),
	};
	expect((await as(north.owner, () => submit(resendOwner, form))).status).toBe(404);
	expect(
		await as(developer, () => submit(resendOwner, { ...form, owner: "other@hall.example" })),
	).toHaveProperty("issues");
	expect(await as(developer, () => submit(addOrganization, input))).toHaveProperty("issues");
	expect(await as(developer, () => submit(resendOwner, form))).toMatchObject({
		status: 200,
		data: { sent: true },
	});
	expect(sent.map((m) => m.to)).toEqual([input.owner]);
	expect(await signedOut(() => data(getInvitation, invitationKey(previous)))).toMatchObject({
		state: "canceled",
	});
	expect(
		await value("select count(*) from invitation where organization_id=? and status='pending'", [
			pending.id,
		]),
	).toBe(1);
	expect(
		await rows("select action from activity where organization_id=? order by id", [pending.id]),
	).toEqual([
		{ action: "created" },
		{ action: "cancelled" },
		{ action: "created" },
		{ action: "resent" },
	]);
	expect(await as(developer, () => submit(resendOwner, form))).toHaveProperty("issues");
});

test("simultaneous creation uses distinct slugs but a repeated owner request commits once", async () => {
	const create = (owner: string) =>
		as(developer, () => submit(addOrganization, { name: "Parallel", owner }));
	const result = await Promise.all([
		create("one@parallel.example"),
		create("two@parallel.example"),
		create("one@parallel.example"),
	]);
	expect(result.filter((answer) => answer.status === 200)).toHaveLength(2);
	expect(sent).toHaveLength(2);
	expect(await value("select count(distinct slug) from organization where name='Parallel'")).toBe(
		2,
	);
});
