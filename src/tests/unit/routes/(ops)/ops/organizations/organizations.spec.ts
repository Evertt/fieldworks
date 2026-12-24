/** Adding an organization: who may, and that its owner is mailed the way in. */
import { beforeEach, expect, test, vi } from "vite-plus/test";

import type { Mail } from "#lib/server/mail/index.ts";
import {
	addOrganization,
	getInstallation,
} from "#routes/(ops)/ops/organizations/organizations.remote.ts";
import { getInvitation } from "#routes/invite/[id]/invite.remote.ts";
import { as, call, data, north, shltr, signedOut, submit } from "#unit/lib/server/harness/index.ts";

const settings = vi.hoisted(() => ({ developers: [] as string[] }));
vi.mock("#lib/server/bug-reports/settings.ts", () => ({ bugReportSettings: settings }));
const sent = vi.hoisted(() => [] as Mail[]);
vi.mock("#lib/server/mail/send.ts", () => ({
	sendMail: async (mail: Mail) => void sent.push(mail),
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
	const id = /\/invite\/([\w-]+)/.exec(sent[0].text)![1];
	expect(await signedOut(() => data(getInvitation, id))).toMatchObject({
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
