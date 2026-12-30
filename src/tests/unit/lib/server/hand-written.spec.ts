/**
 * The server's recurring problems each have one way (`docs/agents/tenancy.md`, "One way", and
 * `docs/agents/modules.md` for the modules' settings and feeds): these specs refuse the
 * hand-written forms that the helpers replace, as `parameters.spec.ts` does for drizzle's
 * `inArray()`. Each failure names the file and the helper to use instead.
 */
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vite-plus/test";

const root = join(import.meta.dirname, "../../../../..");

/** The app's own TypeScript, without the tests and the seed (Node only, written its own way). */
const appFiles = globSync(["src/**/*.ts"], {
	cwd: root,
	exclude: ["src/tests/**", "src/modules/*/tests/**", "src/lib/server/db/seed/**", "**/*.gen.ts"],
});

/** A file's code without its comments (keeping their lines, so lines are counted right). */
const code = (file: string) =>
	readFileSync(join(root, file), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, (comment) =>
		comment.replace(/[^\n]/g, ""),
	);

/** `file: line` of every match of `pattern` in the app's files (but `except`). */
function offenders(pattern: RegExp, except: readonly string[] = []) {
	const found: string[] = [];
	for (const file of appFiles) {
		if (except.includes(file)) continue;
		const text = code(file);
		for (const match of text.matchAll(new RegExp(pattern.source, `${pattern.flags}g`))) {
			found.push(`${file}:${text.slice(0, match.index).split("\n").length}`);
		}
	}
	return found;
}

/** The tables of the app's schemas, by their name in the code. */
const tables = new Set(
	globSync(["src/lib/server/db/schema/*.ts", "src/modules/*/server/schema.ts"], {
		cwd: root,
	}).flatMap((file) =>
		[...code(file).matchAll(/export const (\w+) = (?:sqliteTable|tenantTable)\(/g)].map(
			([, name]) => name,
		),
	),
);

describe("tenant scoping", () => {
	it("looks a record up by id with idInTenant(), not and(eq(table.id, id), inTenant(table))", () => {
		const pattern =
			/and\(\s*eq\((\w+)\.id,[^()]*(?:\([^()]*\))?[^()]*\),\s*inTenant\(\1\),?\s*\)|and\(\s*inTenant\((\w+)\),\s*eq\(\2\.id,[^()]*(?:\([^()]*\))?[^()]*\),?\s*\)/;
		// idInTenant() itself; a join's condition is tenantJoin().
		expect(offenders(pattern, ["src/lib/server/auth/session.ts"])).toEqual([]);
	});

	it("joins two tables of the same tenant with sameTenant(), not their organizationIds", () => {
		const found = offenders(/eq\(\s*(\w+)\.organizationId,\s*(\w+)\.organizationId\s*\)/).filter(
			(at) => {
				const [file, line] = at.split(":");
				const text = code(file).split("\n")[Number(line) - 1];
				return [...text.matchAll(/eq\(\s*(\w+)\.organizationId,\s*(\w+)\.organizationId/g)].some(
					([, a, b]) => tables.has(a) && tables.has(b),
				);
			},
		);
		expect(found, "use sameTenant() from #lib/server/auth").toEqual([]);
	});
});

describe("records", () => {
	it("looks a unit, customer or order up by its key with unitBySerial(), customerByCode() or orderByNumber()", () => {
		const key = String.raw`(?:equipment\.serialNumber|customer\.code|order\.number)`;
		const table = String.raw`(?:equipment|customer|order)`;
		const pattern = new RegExp(
			String.raw`and\(\s*eq\(${key},[^()]*\),\s*inTenant\(${table}\)\s*\)|and\(\s*inTenant\(${table}\),\s*eq\(${key},[^()]*\)\s*\)`,
		);
		expect(offenders(pattern)).toEqual([]);
	});

	it("leaves the 404 of a unit, customer or order to core's message", () => {
		const own =
			/^(?:Order \{number\}|Equipment \{serial\}|Unit \{serial\}|Customer \{code\}) not found\.?$/;
		// A shop order is the parts shop's own record, numbered like an order.
		const exempt = new Set(["shop_order_not_found"]);
		const copies = globSync(["src/modules/*/messages/en/*.json"], { cwd: root }).flatMap((file) =>
			Object.entries(JSON.parse(readFileSync(join(root, file), "utf8")) as Record<string, string>)
				.filter(([key, text]) => !exempt.has(key) && own.test(text))
				.map(([key]) => `${file}: ${key}`),
		);
		expect(copies, "use the domain's lookup, which refuses with core's message").toEqual([]);
	});

	it("answers a row or a 404 with orNotFound() (a batch query's with byKey())", () => {
		// The demo's sign-in, behind a flag rather than a row; and the mobile app's QR codes, which
		// run in the browser, on the server's answer.
		expect(
			offenders(/if \(!\w+\) error\(404,/, [
				"src/routes/demo.remote.ts",
				"src/lib/server/records.ts",
				"src/mobile/routes/q/[token]/+page.ts",
			]),
		).toEqual([]);
	});

	it("places a new record with nextPosition(), not max(position) + 1", () => {
		expect(offenders(/max\(\$\{\s*\w+\.position\s*\}\)/, ["src/lib/server/records.ts"])).toEqual(
			[],
		);
	});

	it("moves a record with moveSchema and reorder(), not its own up-or-down picklist", () => {
		expect(offenders(/picklist\(\[\s*"up",\s*"down"\s*\]\)/, ["src/lib/schema.ts"])).toEqual([]);
	});

	it("deletes and logs with deleteAndLog() or defineRemoval()", () => {
		// A deletion logged only when shared (views), with what it changes besides (an order's
		// engineer), or an announcement without a log. A draft's lines are logged by `logLines()`.
		const special = [
			"src/lib/components/data-table/views.remote.ts",
			"src/lib/orders/server/order-changes.ts",
			"src/modules/energy/server/live-simulation.ts",
		];
		expect(offenders(/action:\s*"deleted"/, ["src/lib/server/records.ts", ...special])).toEqual([]);
	});
});

describe("refusals", () => {
	it("refuses with a thrown Refused; invalid() only refuses a remote form's own field", () => {
		const found: string[] = [];
		for (const file of appFiles) {
			const text = code(file);
			for (const match of text.matchAll(/(?<![\w.])invalid\(/g)) {
				// The call's arguments, up to its closing parenthesis.
				let depth = 0;
				let end = match.index + match[0].length - 1;
				do {
					if (text[end] === "(") depth++;
					if (text[end] === ")") depth--;
					end++;
				} while (depth > 0 && end < text.length);
				const call = text.slice(match.index, end);
				if (file.endsWith(".remote.ts") && /\bissue\b/.test(call)) continue;
				// Where a Refused becomes the form's issues.
				if (file === "src/lib/server/refused.ts") continue;
				found.push(`${file}:${text.slice(0, match.index).split("\n").length}`);
			}
		}
		expect(found, "throw new Refused(…) from #lib/server/refused.ts").toEqual([]);
	});

	it("keeps transactions out of remote files: services in server/ make the change", () => {
		// The remote files that still hold one; move it into the section's server/ when you change
		// it, and take it off the list.
		const remaining = [
			"src/lib/components/data-table/views.remote.ts",
			"src/lib/customers/customers.remote.ts",
			"src/lib/customers/detail/portal-access.remote.ts",
			"src/lib/engineers/engineers.remote.ts",
			"src/lib/engineers/form/account.remote.ts",
			"src/lib/equipment/equipment.remote.ts",
			"src/lib/orders/detail/acceptance.remote.ts",
			"src/modules/materials/detail/stock.remote.ts",
			"src/modules/materials/material.remote.ts",
			"src/modules/partner-programme/partners.remote.ts",
			"src/modules/partner-programme/years.remote.ts",
			"src/modules/parts-shop/suggestions/suggested-parts.remote.ts",
			"src/routes/(app)/settings/settings.remote.ts",
		];
		const holding = appFiles.filter(
			(file) => file.endsWith(".remote.ts") && /\.transaction\(/.test(code(file)),
		);
		expect(holding.filter((file) => !remaining.includes(file))).toEqual([]);
		// Moved out already: take it off the list.
		expect(remaining.filter((file) => !holding.includes(file))).toEqual([]);
	});
});

describe("mail", () => {
	/** The files besides `src/lib/server/mail/` that hold `pattern`. */
	const outside = (pattern: RegExp) =>
		appFiles.filter((file) => !file.startsWith("src/lib/server/mail/") && pattern.test(code(file)));

	it("sends with deliverMail() or mailAfterCommit(), not sendMail()", () => {
		// Exactly these: take a file off the list once it no longer does.
		expect(outside(/\bsendMail\(/).toSorted()).toEqual([
			// Account links, which give access: with a required transport, so they're never logged.
			"src/lib/server/auth/better-auth.ts",
			// Keeps why each run's mail failed, to show it.
			"src/modules/automations/server/engine.ts",
			// An account link too.
			"src/routes/(ops)/ops/organizations/organizations.server.ts",
		]);
	});

	it("links to the app with mailLink(), not ORIGIN or the request's address", () => {
		// The request's own address only in server code: a script may read its page's, or a link's.
		const requestOrigin = /\.origin\b|\{\s*origin\b[^}]*\}\s*=[^=>]/;
		const server = /\/server\/|\.(?:server|remote)\.ts$|\+server\.ts$/;
		const found = new Set([
			...outside(/\bORIGIN\b/),
			...outside(requestOrigin).filter((file) => server.test(file)),
		]);
		expect([...found].toSorted()).toEqual([
			"src/env.ts",
			// An old label's link, sent on from its own host to the app's: no mail.
			"src/hooks.server.ts",
			// Paid fictional drafts require a loopback deployment. No link is constructed.
			"src/lib/orders/server/work-draft/demo.ts",
			// `accountLink()`: never the request's address in production.
			"src/lib/server/auth/better-auth.ts",
			// The push services' addresses, not the app's.
			"src/lib/server/push/apple.ts",
			"src/lib/server/push/browser.ts",
			// A script that posts readings, outside the app.
			"src/modules/energy/server/simulator.ts",
		]);
	});
});

describe("modules' settings and integrations", () => {
	const moduleFiles = appFiles.filter((file) => file.startsWith("src/modules/"));

	it("keeps a tenant's settings row with defineTenantSettings()", () => {
		// A table keyed by the organization alone is a tenant's settings singleton: a `tenantTable()`
		// with `key: "tenant"` (`#lib/server/db/columns.ts`).
		const singletons = globSync(["src/modules/*/server/schema.ts"], { cwd: root }).flatMap((file) =>
			[
				...code(file).matchAll(
					/export const (\w+) = tenantTable\(\s*"[^"]+",[^;]*?\{\s*key: "tenant"\s*\},?\s*\);/g,
				),
			].map(([, name]) => `${file}: ${name}`),
		);
		expect(singletons.length).toBeGreaterThan(0);
		const kept = new Set(
			moduleFiles.flatMap((file) =>
				[...code(file).matchAll(/defineTenantSettings\(\s*"[^"]+",\s*(\w+)/g)].map(([, t]) => t),
			),
		);
		expect(
			singletons.filter((at) => !kept.has(at.split(": ")[1])),
			"keep it with defineTenantSettings() from #lib/server/modules/settings.ts",
		).toEqual([]);
		// Nor a lookup of its own: find, else insert the defaults.
		expect(
			offenders(/\.onConflictDoNothing\(\)/).filter((at) =>
				/^src\/modules\/[^/]+\/server\/settings\.ts:/.test(at),
			),
		).toEqual([]);
	});

	it("leaves integration tokens to the core's remote functions and <IntegrationTokensCard>", () => {
		const own = moduleFiles.filter((file) =>
			/\b(?:issueIntegrationToken|revokeIntegrationToken|integrationTokens)\b/.test(code(file)),
		);
		// A module's demo seeds its tenant a known token with seedIntegrationToken().
		expect(own, "use #lib/modules/settings/integration-tokens.remote.ts").toEqual([]);
		const copies = globSync(["src/modules/*/messages/en/*.json"], { cwd: root }).flatMap((file) =>
			Object.keys(JSON.parse(readFileSync(join(root, file), "utf8")) as object)
				.filter((key) => /^[a-z]+_tokens?_/.test(key))
				.map((key) => `${file}: ${key}`),
		);
		expect(copies, "the token messages are common_token_*").toEqual([]);
	});

	it("takes a feed's JSON batch with jsonIngest(), which reads the body with textUpTo()", () => {
		expect(offenders(/\btextUpTo\(/, ["src/lib/server/modules/integrations.ts"])).toEqual([]);
		const endpoints = moduleFiles.filter((file) => /\/routes\/\(api\)\/.*\+server\.ts$/.test(file));
		expect(endpoints.length).toBeGreaterThan(0);
		expect(
			endpoints.filter((file) => /export const POST\b(?!\s*=\s*jsonIngest\()/.test(code(file))),
			"export const POST = jsonIngest({ maxBytes }, handle)",
		).toEqual([]);
	});

	it("notes a daily run of automatic orders with dailyOrderRun()", () => {
		expect(
			offenders(/\blastRunAt:\s*Temporal\.Now/, ["src/lib/server/jobs/automatic-orders.ts"]),
			"use dailyOrderRun() from #lib/server/jobs/automatic-orders.ts",
		).toEqual([]);
	});
});

describe("units by audience", () => {
	it("reads the units of orders with listedUnitsOf(), not a select of orderUnit joined to equipment", () => {
		// A select whose fields name a unit's serial number, from `orderUnit` joined to its unit.
		const pattern =
			/\.select\(\{(?:(?!\.select\()[\s\S]){0,600}?equipment\.serialNumber(?:(?!\.select\()[\s\S]){0,400}?\.from\(orderUnit\)\s*\.innerJoin\(\.\.\.tenantJoin\(equipment, orderUnit\.equipmentId\)\)/;
		expect(
			offenders(pattern, ["src/lib/orders/server/units.ts"]),
			"use listedUnitsOf(orderIds, { columns, where }) or seenBy(scope) from #lib/orders/server",
		).toEqual([]);
	});

	it("reads a portal's units and locations with readUnits() and readLocation()", () => {
		// The portals' remote files select no unit or location of their own.
		const portals = appFiles.filter((file) =>
			/^src\/routes\/\(mobile\)\/\((?:engineer|customer)\)\/.*\.remote\.ts$/.test(file),
		);
		expect(portals.length).toBeGreaterThan(0);
		expect(
			portals.filter((file) => /\.from\((?:equipment|equipmentLocation)\)/.test(code(file))),
			"use readUnits(scope, where) / readLocation(scope, id) from #lib/equipment/server",
		).toEqual([]);
	});
});

it("asks for a day's orders with plannedOn() or plannedIn(): a job may take several", () => {
	const pattern =
		/\b(?:gte|gt|lte|lt|between|inDays)\(\s*order\.scheduled(?:For|Until)\b|\bdayOf\(\s*[\w.]+\.scheduledFor!?\s*\)\s*\.equals\(/;
	expect(
		offenders(pattern, [
			"src/lib/orders/server/crew.ts",
			// By the hour, for what's free.
			"src/lib/orders/server/availability.ts",
			// Each counts once: in the period it starts.
			"src/lib/customers/server/budget.ts",
			// What is still to start, or has ended.
			"src/routes/(app)/(dashboard)/dashboard.remote.ts",
			"src/routes/(mobile)/(planner)/planner/planner.remote.ts",
			"src/modules/trips/server/read.ts",
			"src/modules/trips/server/seed.ts",
			// Whether a card is dropped on the cell it came from.
			"src/modules/schedule/board/board-drag.svelte.ts",
		]),
		"use plannedOn() from #lib/orders/server/index.ts, and crewOn() for who is there",
	).toEqual([]);
});

it("writes order appointments only in Orders, through appointment and moveWindow", () => {
	const outside = appFiles.filter((file) => !file.startsWith("src/lib/orders/"));
	expect(outside.filter((file) => /\.(?:update|insert)\(order\)/.test(code(file)))).toEqual([]);
	expect(
		appFiles.filter(
			(file) =>
				/^(src\/lib\/orders|src\/modules\/(schedule|partners|trips))\//.test(file) &&
				/\.toZonedDateTime\(\s*\{[^}]*plainTime/.test(code(file)),
		),
	).toEqual(["src/lib/orders/appointment.ts"]);
});

it("counts a month's planned orders with plannedPerDay()", () => {
	expect(
		offenders(/\bmonthGrid\(/, ["src/lib/dates.ts", "src/lib/orders/server/planned-days.ts"]),
		"use plannedPerDay(day) from #lib/orders/server",
	).toEqual([]);
});

it("collects absences and reservations only in absencesBetween and engineerAvailability", () => {
	expect(
		offenders(/\bcollect\(\s*(?:absences|reservations)\b/, [
			"src/lib/engineers/server/absences.ts",
			"src/lib/orders/server/availability.ts",
		]),
	).toEqual([]);
});

it("resolves dispatch addresses through workSitesOf", () => {
	expect(
		appFiles.filter(
			(file) =>
				/^src\/modules\/(partners|trips)\/server\//.test(file) &&
				/\b(?:orderSite|customerSite)\./.test(code(file)) &&
				!file.endsWith("/schema.ts"),
		),
	).toEqual([]);
});

it("dispatches order saves and hours through their own transactional hooks", () => {
	expect(
		offenders(/\bsave\(\s*(?:saving|saved|hoursChanged)\b/, ["src/lib/orders/server/hooks.ts"]),
	).toEqual([]);
	expect(code("src/lib/orders/server/time.ts")).not.toMatch(/\bsaveOrderParts\b/);
	expect(offenders(/\b(?:OrderSaving|previousCustomerId)\b/)).toEqual([]);
});
