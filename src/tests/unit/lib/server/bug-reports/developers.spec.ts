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

/** What each file imports from `runs.ts`: `startRun()`, which checks nobody, only the three wrappers. */
const imports: Record<string, string> = {
	"lib/server/per-request.ts": "currentRun",
	"lib/server/auth/session.ts": "currentRun",
	"lib/server/auth/system.ts": "currentRun, startRun",
	"lib/server/bug-reports/developers.ts": "startRun",
	"lib/server/push/subscriber.ts": "startRun",
};

/**
 * Whether a file reaches `runs.ts` in another way than its line in `imports`. Any import or
 * re-export has to name the file, whatever it calls what's in it; and a wrapper names `startRun`
 * twice only, to import and to call it, so it doesn't pass it on.
 */
function reachesRuns(path: string, source: string) {
	const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
	const count = (pattern: RegExp) => code.match(pattern)?.length ?? 0;
	const named = count(/["'`](?:[^"'`\n]*\/)?runs(?:\.[jt]s)?["'`]/g);
	const names = imports[path];
	if (!names) return named > 0;
	const calls = names.includes("startRun") ? 1 : 0;
	return (
		named !== 1 ||
		!code.includes(`import { ${names} } from`) ||
		count(/\bstartRun\(/g) !== calls ||
		count(/\bstartRun\b/g) !== calls * 2
	);
}

test("only the system's, the developers' and the push subscribers' wrapper can start a run", () => {
	const src = join(import.meta.dirname, "../../../../../../src");
	const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter(
		(path) => /\.(ts|svelte)$/.test(path) && !/(^|\/)tests\//.test(path),
	);
	expect(files).toEqual(expect.arrayContaining(Object.keys(imports)));
	const others = files.filter((path) => reachesRuns(path, readFileSync(join(src, path), "utf8")));
	expect(others).toEqual([]);
});

test.each([
	["lib/other.ts", `import { startRun as go } from "#lib/server/auth/runs.ts"; go(run, work);`],
	["lib/other.ts", `import * as all from "../server/auth/runs.ts"; all.startRun<T>(run, work);`],
	["lib/other.ts", `const { startRun: go } = await import("#lib/server/auth/runs.ts");`],
	["lib/server/auth/index.ts", `export * from "./runs.ts";`],
	["lib/server/auth/session.ts", `import { currentRun, startRun } from "./runs.ts";`],
	[
		"lib/server/auth/system.ts",
		`import { currentRun, startRun } from "./runs.ts"; startRun(run, work); export { startRun };`,
	],
])("the guard finds a way around it in %s: %s", (path, source) => {
	expect(reachesRuns(path, source)).toBe(true);
});
