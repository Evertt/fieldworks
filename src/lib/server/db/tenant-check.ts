/**
 * Notices a statement on a tenant's table that names no tenant: a forgotten `inTenant()` reads or
 * changes every organization's rows. The database shows each statement to `tenantCheck()` before it
 * runs (`index.ts`), which refuses such a statement in development and tests, and logs it once
 * elsewhere, where the request goes on.
 *
 * It's a net, not a proof. It reads the SQL's text, so it only sees statements that run, and one
 * condition on a tenant is enough for the whole statement: a join that forgets `sameTenant()` beside
 * a scoped table passes. The tests of tenant isolation stay needed.
 */

/** A statement that's right without a tenant, on `table` (none: on any). */
interface Exception {
	table?: string;
	statement: RegExp;
}

/** A condition that finds a row by `column`. */
const by = (column: string) => new RegExp(`"(?:${column})"\\s*=\\s*\\?`);

/**
 * The statements that are right without a tenant. Add one only for a statement that can't know its
 * tenant, or that is about all of them; otherwise add the condition.
 */
const exceptions: readonly Exception[] = [
	// What tells the tenant: a sticker's code (`findQrTargets()`), an integration's token.
	{ table: "equipment", statement: by("qr_token|old_qr_code") },
	{ table: "equipment_location", statement: by("qr_token|old_qr_code") },
	{ table: "integration_token", statement: by("token_hash") },
	// A browser has one push address, which moves with it to another organization.
	{ table: "push_subscription", statement: by("endpoint") },
	// The rows that go with a deleted record (`undo/rows.ts`): they're found by the whole key of a
	// row that was read in its tenant.
	{ statement: /from json_each\(\?\) as parent cross join/ },
	// Totals of each organization, for customer service (`/ops`) and the jobs that go through all.
	{ statement: /group by (?:"\w+"\.)?"organization_id"/ },
	// Finds no row at all: what `visibleOrNone()` asks for a viewer who reads none of the type. Only
	// as the whole condition of the whole statement, not in a subquery or one part of a union.
	{ statement: /^select (?:(?!\bunion\b)[^])* where 0(?: order by [^()]*)?$/i },
];

const texts = /'(?:[^']|'')*'/g;
const tableNames = /\b(?:from|join|update)\s+"?(\w+)"?/gi;
/** What an update sets, up to its conditions: moving a row to a tenant isn't looking in one. */
const assignments = /\bset\b.*?(?=\bwhere\b|$)/gis;
/** A tenant column (also an optional reference's, `door_organization_id`) held to a value. */
const tenantCondition = /organization_id"?\s*(?:=\s*[?']|in\s*\()/i;

/** The tables of `tenantTables` that `query` reads or changes without naming a tenant. */
export function tablesWithoutTenant(query: string, tenantTables: ReadonlySet<string>): string[] {
	const code = query.replace(texts, "''");
	const used = new Set([...code.matchAll(tableNames)].map(([, table]) => table));
	const found = [...used].filter((table) => tenantTables.has(table));
	if (!found.length) return [];
	const conditions = code.replace(assignments, "");
	if (tenantCondition.test(conditions)) return [];
	const allowed = exceptions.filter(({ statement }) => statement.test(conditions));
	return found.filter((name) => !allowed.some(({ table }) => !table || table === name));
}

/** A statement on a tenant's table that names no tenant. */
class NoTenant extends Error {
	constructor(tables: readonly string[], query: string) {
		super(
			`A statement names no tenant, on ${tables.join(", ")} (scope it with inTenant(), ` +
				`docs/agents/tenancy.md; the exceptions are in #lib/server/db/tenant-check.ts): ` +
				query.slice(0, 500),
		);
	}
}

/** How many statements a check remembers, as some are made anew for each search. */
const REMEMBERED = 2000;

/**
 * A check of each statement on `tables`: with `refuse` it throws for one without a tenant, else it
 * tells `report`, once for each statement. It remembers the statements it has read, by their text.
 */
export function tenantCheck({
	tables,
	refuse,
	report,
}: {
	tables: ReadonlySet<string>;
	refuse: boolean;
	report: (tables: string[], query: string) => void;
}) {
	const seen = new Set<string>();
	return (query: string) => {
		if (seen.has(query)) return;
		const found = tablesWithoutTenant(query, tables);
		if (found.length && refuse) throw new NoTenant(found, query);
		if (seen.size >= REMEMBERED) seen.clear();
		seen.add(query);
		if (found.length) report(found, query);
	};
}
