/**
 * `asDeveloperIn()`: a developer's work in an organization they needn't be a member of. In that
 * tenant only, under their own name, and never without the developers' gate.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeEach, expect, test, vi } from "vite-plus/test";

import { mayRead } from "#lib/server/access/index.ts";
import { viewer } from "#lib/server/access/viewer.ts";
import { recordActivityAfter } from "#lib/server/activity/index.ts";
import {
	asSystem,
	currentTenant,
	requireManager,
	systemTenant,
	tenantOf,
} from "#lib/server/auth/index.ts";
import { asDeveloperIn } from "#lib/server/bug-reports/developers.ts";
import { perRequest } from "#lib/server/per-request.ts";
import {
	as,
	north,
	organizationId,
	rows,
	shltr,
	signedOut,
	south,
	value,
} from "#unit/lib/server/harness/index.ts";

const settings = vi.hoisted(() => ({ developers: [] as string[] }));
vi.mock("#lib/server/bug-reports/settings.ts", () => ({ bugReportSettings: settings }));

// SHLTR's planner: no manager at home, and no member of North or South.
const developer = shltr.member;
beforeEach(() => {
	settings.developers = [developer.email.toLowerCase()];
});

const here = async () => {
	const { organizationId, user, roles } = currentTenant();
	return { organizationId, email: user.email, roles, viewer: await viewer() };
};

test("works in the chosen organization as the developer, and at home again afterwards", async () => {
	await as(developer, async () => {
		const home = await here();
		expect(home).toMatchObject({
			organizationId: organizationId("shltr"),
			viewer: { audience: "office", manager: false },
		});
		const seen = await asDeveloperIn(organizationId("north"), async () => {
			expect(requireManager().organizationId).toBe(organizationId("north"));
			expect(systemTenant()).toBeUndefined();
			return here();
		});
		expect(seen).toEqual({
			organizationId: organizationId("north"),
			email: developer.email,
			roles: ["admin"],
			viewer: { audience: "office", manager: true },
		});
		expect(await here()).toEqual(home);
	});
});

test("logs the developer's name in that organization's log only", async () => {
	const before = await rows("select organization_id, count(*) n from activity group by 1");
	const subject = { type: "customer", id: 1, label: "By a developer" } as const;
	await as(developer, () =>
		asDeveloperIn(organizationId("north"), () =>
			recordActivityAfter({ action: "updated", subject, note: "why" }),
		),
	);
	const [account] = await rows<{ id: string; name: string }>(
		"select id, name from user where email = ?",
		[developer.email],
	);
	expect(
		await rows(
			"select organization_id, user_id, user_name, note from activity where subject_label = ?",
			[subject.label],
		),
	).toEqual([
		{
			organization_id: organizationId("north"),
			user_id: account.id,
			user_name: account.name,
			note: "why",
		},
	]);
	const after = await rows("select organization_id, count(*) n from activity group by 1");
	const others = (counts: typeof before) =>
		counts.filter((row) => row.organization_id !== organizationId("north"));
	expect(others(after)).toEqual(others(before));
});

test("reads that organization's records, not another's", async () => {
	const customerOf = (key: "north" | "south") =>
		value("select id from customer where organization_id = ? limit 1", [organizationId(key)]);
	const [ofNorth, ofSouth] = [await customerOf("north"), await customerOf("south")];
	const reads = await as(developer, () =>
		asDeveloperIn(organizationId("north"), async () => [
			await mayRead({ type: "customer", id: String(ofNorth) }),
			await mayRead({ type: "customer", id: String(ofSouth) }),
		]),
	);
	expect(reads).toEqual([true, false]);
});

test("a lookup kept per request is kept per run, also side by side", async () => {
	const lookup = perRequest(() => currentTenant().organizationId);
	await as(developer, async () => {
		expect(lookup()).toBe(organizationId("shltr"));
		expect(
			await Promise.all(
				(["north", "south"] as const).map((key) =>
					asDeveloperIn(organizationId(key), async () => {
						await viewer();
						return lookup();
					}),
				),
			),
		).toEqual([organizationId("north"), organizationId("south")]);
		expect(lookup()).toBe(organizationId("shltr"));
	});
});

test("refuses everyone else before any work, and an organization that isn't there", async () => {
	const work = vi.fn();
	const tried = (id: string = organizationId("north")) => asDeveloperIn(id, work);
	for (const actor of [north.owner, north.admin, south.owner, shltr.owner]) {
		await expect(as(actor, () => tried())).rejects.toMatchObject({ status: 404 });
	}
	await expect(signedOut(() => tried())).rejects.toMatchObject({ status: 401 });
	await expect(as(developer, () => tried("nowhere"))).rejects.toMatchObject({ status: 404 });
	// Nor can the system's work turn into a developer's.
	await expect(
		as(developer, async () => {
			const tenant = (await tenantOf(organizationId("south"), { roles: [] }))!;
			return asSystem(tenant, () => tried());
		}),
	).rejects.toMatchObject({ status: 404 });
	expect(work).not.toHaveBeenCalled();
});

test("only the system's and the developers' wrapper start a run", () => {
	const src = join(import.meta.dirname, "../../../../../../src");
	const starters = readdirSync(src, { recursive: true, encoding: "utf8" })
		.filter((path) => /\.(ts|svelte)$/.test(path) && !/(^|\/)tests\//.test(path))
		.filter((path) => /\bstartRun\(\{/.test(readFileSync(join(src, path), "utf8")));
	expect(starters.toSorted()).toEqual([
		"lib/server/auth/system.ts",
		"lib/server/bug-reports/developers.ts",
	]);
});
