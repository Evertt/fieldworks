import { createHash, randomUUID, randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

import type { Source, Row, Table } from "./source.ts";

type Value = string | number | null;
type Values = Record<string, Value>;
type Statement = { sql: string; args: Value[] };
export const hash = (value: string | Uint8Array) =>
	createHash("sha256").update(value).digest("hex");
const fingerprint = (value: unknown) => hash(JSON.stringify(value));
/** The new nullable columns appear on an existing row after migrating Fieldworks. Accept a
 * pre-migration snapshot only when that column is still empty and every old field matches. */
function matchesSnapshot(table: string, current: Record<string, unknown>, expected: unknown) {
	if (fingerprint(current) === expected) return true;
	const column =
		table === "equipment" ? "replace_on" : table === "equipment_location" ? "building" : null;
	if (!column || current[column] !== null) return false;
	const previous = { ...current };
	delete previous[column];
	return fingerprint(previous) === expected;
}
function quote(key: string) {
	if (!/^[a-z_]+$/.test(key)) throw Error("invalid identifier");
	return '"' + key + '"';
}
const where = (keys: Values) =>
	Object.keys(keys)
		.map((k) => quote(k) + "=?")
		.join(" and ");

const natural: Record<string, string[]> = {
	material_supplier: ["material_id"],
	stock_movement_location: ["movement_id"],
	order_line_location: ["line_id"],
	order_unit: ["order_id", "equipment_id"],
	order_colleague: ["order_id", "engineer_id"],
	order_site: ["order_id"],
	order_request: ["order_id"],
	order_signoff: ["order_id"],
};

/** Rehearse SQL on an isolated copy. Apply only the exact statements that passed. */
export class Plan {
	db: DatabaseSync;
	source: Source;
	org: string;
	inviter: string;
	statements: Statement[] = [];
	existingFiles = new Set<string>();
	files = new Map<string, { path: string; digest: string }>();
	errors: string[] = [];
	review: string[] = [];
	skipped: string[] = [];
	counts: Record<string, { insert: number; update: number; unchanged: number }> = {};
	remaining = new Set<string>();
	seen = new Set<string>();
	constructor(db: DatabaseSync, source: Source, slug: string) {
		this.db = db;
		this.source = source;
		const org = db.prepare("select id from organization where slug=?").get(slug);
		if (!org || typeof org.id !== "string" || !/^[a-zA-Z0-9_-]+$/.test(org.id))
			throw Error("choose an existing organization with a safe file prefix");
		this.org = org.id;
		const owner = db
			.prepare(
				"select user_id from member where organization_id=? and instr(','||role||',',',owner,')>0 order by id limit 1",
			)
			.get(this.org);
		if (!owner) throw Error("organization needs an owner");
		this.inviter = String(owner.user_id);
		for (const row of db
			.prepare("select source from import_record where organization_id=?")
			.iterate(this.org)) {
			const key = String(row.source);
			if (!key.startsWith(source.manifest.member + "/"))
				throw Error("organization already bound to another source member");
			this.remaining.add(key);
		}
		for (const row of db
			.prepare("select id from automation where enabled=1 and organization_id=?")
			.iterate(this.org))
			this.errors.push("disable automation " + row.id + " before cutover");
	}
	each(table: Table, fn: (row: Row) => void) {
		for (const row of this.source.data[table]) {
			try {
				fn(row);
			} catch (e) {
				this.errors.push(
					table + "#" + row.id + " " + (e instanceof Error ? e.message : "invalid row"),
				);
			}
		}
	}
	write(sql: string, args: Value[]) {
		if (args.length > 100) throw Error("statement exceeds bind limit");
		const result = this.db.prepare(sql).run(...args);
		this.statements.push({ sql, args });
		return result.lastInsertRowid;
	}
	/** Inputs and SQL identifiers are distinct. Only destinations chosen by the mapping enter SQL. */
	put(table: string, identity: string, fields: Values) {
		const source = this.source.manifest.member + "/" + table + "/" + identity;
		if (this.seen.has(source)) throw Error("duplicate external key " + table);
		this.seen.add(source);
		this.remaining.delete(source);
		const stat = (this.counts[table] ??= { insert: 0, update: 0, unchanged: 0 });
		const name = quote(table);
		const args = { organization_id: this.org, ...fields };
		const digest = fingerprint(args);
		const known = this.db
			.prepare("select * from import_record where organization_id=? and source=?")
			.get(this.org, source);
		const find = (keys: Values) =>
			this.db
				.prepare("select * from " + name + " where organization_id=? and " + where(keys))
				.get(this.org, ...Object.values(keys));
		let keys: Values;
		if (known) {
			keys = JSON.parse(String(known.locator));
			const current = find(keys);
			if (!current || !matchesSnapshot(table, current, known.target_hash))
				throw Error("local edit or deletion in " + table + " — reconcile before retry");
			if (typeof current.object_key === "string") this.existingFiles.add(current.object_key);
			if (digest === known.source_hash) {
				stat.unchanged++;
				return keys.id ?? keys.order_id;
			}
			if (table === "invitation" || table === "portal_contact")
				throw Error("account change requires review");
			this.write(
				"update " +
					name +
					" set " +
					Object.keys(fields)
						.map((k) => quote(k) + "=?")
						.join(",") +
					" where organization_id=? and " +
					where(keys),
				[...Object.values(fields), this.org, ...Object.values(keys)],
			);
			stat.update++;
		} else {
			const values: Values = { ...args };
			if (table === "invitation") values.id = randomUUID();
			// Freeze database defaults for byte-equivalent replay of the rehearsal.
			if (table === "equipment" || table === "equipment_location")
				values.qr_token = randomBytes(12).toString("hex");
			if (
				!("created_at" in values) &&
				this.db.prepare("select 1 from pragma_table_info(?) where name='created_at'").get(table)
			)
				values.created_at = Math.floor(Date.now() / 1000);
			const names = Object.keys(values);
			const id = this.write(
				"insert into " +
					name +
					" (" +
					names.map(quote).join(",") +
					") values (" +
					names.map(() => "?").join(",") +
					")",
				Object.values(values),
			);
			keys = natural[table]
				? Object.fromEntries(natural[table].map((k) => [k, values[k]]))
				: { id: values.id ?? Number(id) };
			stat.insert++;
		}
		const result = find(keys);
		if (!result) throw Error("identity changed in " + table);
		this.write(
			"insert into import_record (organization_id,source,target,locator,source_hash,target_hash) values (?,?,?,?,?,?) on conflict(organization_id,source) do update set source_hash=excluded.source_hash,target_hash=excluded.target_hash",
			[this.org, source, table, JSON.stringify(keys), digest, fingerprint(result)],
		);
		return keys.id ?? keys.order_id;
	}
	id(table: string, key: string, fields: Values) {
		const id = this.put(table, key, fields);
		if (typeof id !== "number") throw Error("expected numeric key");
		return id;
	}
	report() {
		for (const key of this.remaining)
			this.errors.push("missing previously imported row, no implicit deletion: " + key);
		if (this.db.prepare("pragma foreign_key_check").get())
			this.errors.push("foreign key check failed");
		return {
			member: this.source.manifest.member,
			schema: this.source.manifest.schema,
			organizationId: this.org,
			source: this.source.manifest.counts,
			target: this.counts,
			skipped: this.skipped,
			review: this.review,
			errors: this.errors,
		};
	}
}
