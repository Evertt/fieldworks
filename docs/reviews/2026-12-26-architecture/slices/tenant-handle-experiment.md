# Experiment: can the database layer own the tenant?

26 December 2026, on `f29e6e3c`, in a throwaway worktree. Astra rejected my prototype (README, D1) and named what would
change its mind: the old checks must be _gone_, not doubled, and the handle alone must hold, on both database adapters.
Astra wrote its criteria before it saw a result.

## What ran

- **The handle on**: every statement of the app goes through `handle.ts` (below), which puts the tenant's rows in front of
  the tables it names, and adds the tenant to the target of an update, a delete and a conflicting insert.
- **The old checks silent**: `inTenant()`, `idInTenant()`, `idsInTenant()`, `tenantJoin()` and `sameTenant()` say `1 = 1` about the tenant (what they say about an id stays).
- **Control**: the old checks silent and the handle off.
- **Two adapters**: libsql, as on Node, and the app's own `durable.ts` on a stand-in for Cloudflare's storage
  (`node:sqlite`). The app itself did not run on `workerd`; the mechanism did (README, appendix).

## Result

The whole server suite, 4,580 tests; of these, 1,378 call the real server functions on the seeded database.

| Run                                   | Failures, real server functions | All failures | Adapter     |
| ------------------------------------- | ------------------------------- | ------------ | ----------- |
| As it is                              | 0 / 2                           | 3 / 3        | libsql / DO |
| Control: old checks silent, no handle | 346 / 347                       | 423 / 424    | libsql / DO |
| **Old checks silent, handle on**      | **9 / 9** (the same nine)       | 64 / 66      | libsql / DO |

"As it is" has three failures of its own per adapter: two that ran out of time or count queries, and the wiki's line
numbers, which my edits moved.

**The nine, each looked up:**

| Test                                           | Why                                                                                             |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Developers read every tenant's bug reports (2) | meant to cross tenants: needs `platform()`                                                      |
| A phone's push subscription changes hands (1)  | meant to cross tenants: needs `platform()`                                                      |
| A scanned QR code of another organization (1)  | meant to cross tenants: needs `platform()`                                                      |
| Members, invitations, an account's manager (3) | the login library's tables, which the experiment left out: **they still need their own checks** |
| The text of a condition (1)                    | compares SQL text, which changed                                                                |
| Credit notes in the programme's revenue (1)    | the _test_ builds a query in the tenant and runs it outside: strict mode refuses it             |

The other 55 (on libsql): 52 in specs whose hand-made database doesn't pass through the handle, the wiki's line numbers, one
spec whose clean-up ("delete everything") the handle rightly kept to one tenant, and one more query that a test builds in the
tenant and runs outside. **None is a statement on a table the handle covers that crossed tenants.** The login library's tables aren't covered: without their old checks three tests do cross, so those stay. The two late queries do teach a rule: work "as"
a tenant (`asSystem()`) must run its queries before it returns, and a query without a tenant must be refused, not answered.

**The door for every tenant.** The partner module first failed 9 of its 12 tests; two functions needed `platform()`
(`tenantOf()`, `enabledModules()`), and then all passed, both halves of a partner's order in one transaction included.
Besides these and the four above, only lookups _before_ a tenant is known read without one: a user's memberships, an
integration's token, a QR code, an invitation, and the daily jobs' list of organizations.

**Astra's direct criteria**: six tests, on both adapters, all pass, and all fail without the handle. Their code is below.

1. A read without a condition answers the tenant's rows, however the table's name is spelled, also in a subquery.
2. `main."order"` and a query's own CTE named like a table are refused before they run.
3. Nested relations stay in the tenant.
4. An update and a delete without a condition touch the tenant's rows only, checked from outside the handle, and an update rolls back.
5. A conflict on a key that all tenants share leaves the other tenant's row alone and answers no row; on the tenant's own row it updates.
6. A query built in one tenant and run in another answers the one it runs in; run without a tenant, it's refused. (Astra would refuse the first case too: a query should keep the tenant it was built for. That's a condition for the real one.)

**Time per statement**, 2,000 lookups by id: libsql 160 → 188 µs, `durable.ts` 87 → 96 µs (medians).

## What it doesn't show

- An `insert` with another tenant's `organization_id` isn't refused yet. The handle must fill in or check that column.
- `handle.ts` finds the target of a write by reading the SQL. The real one does that in the query builder, and refuses raw
  writes outside `platform`.
- The Undo recorder can't read `rowid` through a shadowed table: it must use the primary key.
- Nothing ran on `workerd` with the app, and query plans were compared for the shapes of the first prototype only.

## The handle

```ts
/** EXPERIMENT (throwaway): the database client that keeps every statement in the tenant. */
import { AsyncLocalStorage } from "node:async_hooks";
import { appendFileSync } from "node:fs";

import type { Client, InStatement, Transaction } from "@libsql/client";
import { is } from "drizzle-orm";
import { getTableConfig, SQLiteTable } from "drizzle-orm/sqlite-core";

import * as moduleSchema from "./modules.gen.ts";
import * as coreSchema from "./schema.ts";

const on = process.env.HANDLE === "1";
const log = process.env.HANDLE_LOG;

/** Set by session.ts: whose work this is, or nothing. */
export const asking: { tenant: () => string | undefined } = { tenant: () => undefined };

let names: string[] | undefined;
const auth = new Set(["member", "invitation", "session", "account", "user"]);
export function learnTables(schema: Record<string, unknown>) {
	names = Object.values(schema)
		.filter((value) => is(value, SQLiteTable))
		.map((table) => getTableConfig(table as SQLiteTable))
		.filter((table) => table.columns.some((column) => column.name === "organization_id"))
		.map((table) => table.name)
		.filter((name) => !auth.has(name));
	names = [...new Set(names)];
}

const patterns = new Map<string, RegExp>();
function mentions(lower: string, name: string) {
	let pattern = patterns.get(name);
	if (!pattern) {
		// `order` is a keyword: as a table it can only be written quoted.
		pattern =
			name === "order" ? /["`[]order["`\]]/ : new RegExp(`(?<![a-z0-9_])${name}(?![a-z0-9_])`);
		patterns.set(name, pattern);
	}
	return pattern.test(lower);
}

learnTables({ ...coreSchema, ...moduleSchema });

/** The words outside brackets and quotes, with where they are. */
function topWords(sql: string) {
	const words: { word: string; at: number }[] = [];
	let depth = 0;
	for (let i = 0; i < sql.length; i++) {
		const c = sql[i];
		if (c === "'" || c === '"' || c === "`") {
			i = sql.indexOf(c, i + 1);
			if (i < 0) break;
		} else if (c === "(") depth++;
		else if (c === ")") depth--;
		else if (depth === 0 && /[a-z]/i.test(c)) {
			const word = /^[a-z_]+/i.exec(sql.slice(i))![0];
			words.push({ word: word.toLowerCase(), at: i });
			i += word.length - 1;
		}
	}
	return words;
}

const between = (sql: string, at: number, text: string) => sql.slice(0, at) + text + sql.slice(at);

export function scoped(sql: string, tenant: string): string {
	const lower = sql.toLowerCase();
	const first = /^\s*([a-z]+)/.exec(lower)?.[1];
	if (!first || !["select", "with", "insert", "update", "delete", "replace"].includes(first)) {
		return sql;
	}
	if (/(?<![a-z0-9_"])"?(main|temp)"?\s*\./.test(lower)) {
		throw new Error(`Refused: a statement names its schema: ${sql}`);
	}
	const used = names!.filter((name) => mentions(lower, name));
	if (!used.length) return sql;
	const literal = `'${tenant.replaceAll("'", "''")}'`;
	let text = sql;

	const words = topWords(sql);
	const verb = words.find(({ word }) => ["select", "insert", "update", "delete"].includes(word))!;
	if (verb.word !== "select") {
		const target = /^(?:insert\s+(?:or\s+\w+\s+)?into|update|delete\s+from)\s+"?([a-z0-9_]+)"?/i
			.exec(sql.slice(verb.at))?.[1]
			.toLowerCase();
		if (!target) throw new Error(`Refused: a write without a clear target: ${sql}`);
		if (names!.includes(target)) {
			const mine = `"${target}"."organization_id" = ${literal}`;
			const after = words.filter(({ at }) => at > verb.at);
			const returning = after.find(({ word }) => word === "returning");
			const end = returning?.at ?? sql.length;
			if (verb.word === "insert") {
				const doUpdate = after.findIndex(
					({ word }, i) => word === "do" && after[i + 1]?.word === "update",
				);
				if (doUpdate >= 0) {
					const where = after.slice(doUpdate).find(({ word }) => word === "where");
					text = where
						? `${sql.slice(0, where.at)}where ${mine} and (${sql.slice(where.at + 5, end)}) ${sql.slice(end)}`
						: between(sql, end, ` where ${mine} `);
				}
			} else {
				const where = after.find(({ word }) => word === "where");
				text = where
					? `${sql.slice(0, where.at)}where ${mine} and (${sql.slice(where.at + 5, end)}) ${sql.slice(end)}`
					: between(sql, end, ` where ${mine} `);
			}
		}
	}

	const shadows = used
		.map(
			(name) =>
				`"${name}" as not materialized (select * from main."${name}" where organization_id = ${literal})`,
		)
		.join(", ");
	const own = /^\s*with\s+(recursive\s+)?/i.exec(text);
	if (own) {
		const rest = text.slice(own[0].length);
		for (const [, name] of rest.matchAll(
			/(?:^|,)\s*"?([a-z0-9_]+)"?\s*(?:\([^)]*\))?\s+as\s*\(/gi,
		)) {
			if (used.includes(name.toLowerCase()) && names!.includes(name.toLowerCase())) {
				throw new Error(`Refused: a CTE named as a table: ${name}`);
			}
		}
		return `with ${own[1] ?? ""}${shadows}, ${rest}`;
	}
	return `with ${shadows} ${text}`;
}

const everyTenant = new AsyncLocalStorage<boolean>();

/** The door to every tenant's rows: `work`'s statements aren't scoped. */
export const platform = <T>(work: () => Promise<T>): Promise<T> =>
	everyTenant.run(true, async () => await work());
/** The end of it, for work in a run of a tenant's own. */
export const within = <T>(work: () => T): T => everyTenant.run(false, work);

function rewritten(statement: InStatement): InStatement {
	if (!on) return statement;
	const tenant = everyTenant.getStore() ? undefined : asking.tenant();
	if (everyTenant.getStore()) return statement;
	const sql = typeof statement === "string" ? statement : statement.sql;
	if (!tenant) {
		if (names?.some((name) => mentions(sql.toLowerCase(), name))) {
			if (log) {
				Error.stackTraceLimit = 80;
				const frames = new Error().stack!.split("\n");
				const own = frames.filter(
					(f) =>
						/\/src\//.test(f) &&
						!/server\/db\/(handle|serialize|index|node-storage|durable)/.test(f),
				);
				const from = own[0]?.replace(/.*\/tenant-handle\//, "").replace(/\)?$/, "") ?? "unknown";
				appendFileSync(log, `${from}\t${sql.slice(0, 120).replaceAll("\n", " ")}\n`);
			}
			if (process.env.STRICT === "1") throw new Error(`Refused: no tenant for: ${sql}`);
		}
		return statement;
	}
	const text = scoped(sql, tenant);
	return typeof statement === "string" ? text : { ...statement, sql: text };
}

/** The text of a statement for the Durable Object's adapter. */
export const rewrittenText = (sql: string) => {
	const statement = rewritten(sql);
	return typeof statement === "string" ? statement : statement.sql;
};

/** `base`, whose statements are the asker's tenant's. */
export function tenantClient<T extends Client | Transaction>(base: T): T {
	if (!on) return base;
	return new Proxy(base, {
		get(target, property) {
			const value = Reflect.get(target, property, target);
			if (property === "execute") {
				return (statement: InStatement, args?: never) =>
					args === undefined
						? target.execute(rewritten(statement))
						: target.execute(rewritten({ sql: statement as string, args }));
			}
			if (property === "batch") {
				return (statements: InStatement[], ...rest: never[]) =>
					(target.batch as (...all: unknown[]) => unknown)(statements.map(rewritten), ...rest);
			}
			if (property === "transaction") {
				return async (...args: never[]) =>
					tenantClient(await (target as Client).transaction(...(args as [])));
			}
			return typeof value === "function" ? value.bind(target) : value;
		},
	});
}
```

## The six tests

```ts
/** EXPERIMENT (throwaway): what Astra asked of the handle, on the seeded demo database. */
import { eq, sql } from "drizzle-orm";
import { expect, test } from "vite-plus/test";

import { asking, platform } from "#lib/server/db/handle.ts";
import { db } from "#lib/server/db/index.ts";
import { activity, customer, order, orderSignoff } from "#lib/server/db/schema.ts";
import { as, north, organizationId, rows, south, value } from "#unit/lib/server/harness/index.ts";

const [N, S] = [organizationId("north"), organizationId("south")];
const count = (table: string, id: string) =>
	value<number>(`select count(*) from "${table}" where organization_id = ?`, [id]);
void asking;

test("reads without a condition: every spelling is the tenant's", async () => {
	const mine = await count("order", S);
	const all = await value<number>(`select count(*) from "order"`);
	expect(all).toBeGreaterThan(mine);
	await as(south.owner, async () => {
		expect((await db.select().from(order)).length).toBe(mine);
		for (const name of ['"order"', '"ORDER"', "[Order]", "`order`"]) {
			const found = await db.all<{ n: number }>(sql.raw(`select count(*) as n from ${name}`));
			expect(found[0].n, name).toBe(mine);
		}
		const nested = await db.all<{ n: number }>(
			sql.raw(`select (select count(*) from (select * from "order")) as n`),
		);
		expect(nested[0].n).toBe(mine);
	});
});

test("shapes it can't answer for are refused before they run", async () => {
	await as(south.owner, async () => {
		for (const text of [
			`select count(*) from main."order"`,
			`select count(*) from "main"."order"`,
			`with "order" as (select 1 as x) select * from "order"`,
		]) {
			await expect(async () => db.all(sql.raw(text)), text).rejects.toThrow(/Refused|Failed query/);
		}
	});
});

test("nested relations, also through a filter on the child", async () => {
	await as(south.owner, async () => {
		const found = await db.query.customer.findMany({ with: { sites: true, orders: true } });
		expect(found.length).toBe(await count("customer", S));
		const inside = found.flatMap((c) => [...c.sites, ...c.orders]);
		expect(inside.length).toBeGreaterThan(0);
		expect(new Set(inside.map((row) => row.organizationId))).toEqual(new Set([S]));
	});
});

test("an update and a delete without a condition touch the tenant's rows only; and roll back", async () => {
	const before = await rows(`select id, description from "order" where organization_id = ?`, [N]);
	await as(south.owner, async () => {
		await db.update(customer).set({ city: "Changed" });
		await expect(
			db.transaction(async (tx) => {
				await tx.update(order).set({ description: "changed" });
				expect((await tx.select().from(order)).every((o) => o.description === "changed")).toBe(
					true,
				);
				throw new Error("refused");
			}),
		).rejects.toThrow("refused");
	});
	expect(
		await value(`select count(*) from customer where city = 'Changed' and organization_id != ?`, [
			S,
		]),
	).toBe(0);
	expect(await value(`select count(*) from customer where city = 'Changed'`)).toBe(
		await count("customer", S),
	);
	expect(await value(`select count(*) from "order" where description = 'changed'`)).toBe(0);
	expect(await rows(`select id, description from "order" where organization_id = ?`, [N])).toEqual(
		before,
	);

	const notes = () => rows(`select id from activity where organization_id = ? order by id`, [N]);
	const [theirs, mine] = [await notes(), await count("activity", S)];
	expect(theirs.length).toBeGreaterThan(0);
	expect(mine).toBeGreaterThan(0);
	await as(south.owner, async () => void (await db.delete(activity)));
	expect(await count("activity", S)).toBe(0);
	expect(await notes()).toEqual(theirs);
});

test("a conflict on a key of every tenant's leaves the other tenant's row alone", async () => {
	const orderId = await value<number>(`select id from "order" where organization_id = ? limit 1`, [
		N,
	]);
	await rows(
		`insert into order_signoff (organization_id, order_id, signer_name, signed_at) values (?, ?, 'Theirs', 1)`,
		[N, orderId],
	);
	const read = () => rows(`select * from order_signoff where order_id = ?`, [orderId]);
	const theirs = await read();
	expect(theirs).toHaveLength(1);
	const sign = (organizationId: string, id: number, signerName: string) =>
		db
			.insert(orderSignoff)
			.values({ organizationId, orderId: id, signerName, signedAt: Temporal.Now.instant() })
			.onConflictDoUpdate({ target: orderSignoff.orderId, set: { signerName } })
			.returning({ signerName: orderSignoff.signerName });
	// Nothing is changed and nothing thrown: the caller sees that no row came back.
	expect(await as(south.owner, async () => await sign(S, orderId, "Someone else"))).toEqual([]);
	expect(await read()).toEqual(theirs);
	// The same on the tenant's own row does change it.
	expect(await as(north.owner, async () => await sign(N, orderId, "Ours"))).toEqual([
		{ signerName: "Ours" },
	]);
	expect(await read()).toMatchObject([{ signer_name: "Ours" }]);
});

test("a query made in one tenant and run in another answers the one it runs in; none: refused", async () => {
	const made = await as(south.owner, () => ({ query: db.select().from(order) }));
	const ran = await as(north.owner, async () => await made.query);
	expect(new Set(ran.map((row) => row.organizationId))).toEqual(new Set([N]));
	const again = await as(south.owner, () => ({ query: db.select().from(order) }));
	await expect(async () => await again.query).rejects.toThrow();
	expect((await platform(async () => await db.select().from(order))).length).toBe(
		await value(`select count(*) from "order"`),
	);
});

test("time per statement", async () => {
	await as(south.owner, async () => {
		const [one] = await db.select({ id: order.id }).from(order).limit(1);
		const took: number[] = [];
		for (let i = 0; i < 2000; i++) {
			const at = performance.now();
			await db.select().from(order).where(eq(order.id, one.id));
			took.push(performance.now() - at);
		}
		took.sort((a, b) => a - b);
		const { appendFileSync } = await import("node:fs");
		appendFileSync(
			process.env.TIMES!,
			`${process.env.ADAPTER ?? "libsql"} handle=${process.env.HANDLE ?? 0} median ${(took[1000] * 1000).toFixed(0)}µs p95 ${(took[1900] * 1000).toFixed(0)}µs\n`,
		);
	});
});
```
