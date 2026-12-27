/**
 * A small database of an order's tables, for a spec that replaces the modules' hooks and the activity
 * log around the order services (the others use the seeded one, `#unit/lib/server/harness`):
 *
 * ```ts
 * vi.mock("#lib/server/db/index.ts", async () => {
 *   const { openOrderFixture } = await import("./order-fixture.test-support.ts");
 *   return openOrderFixture("insert into customer values (1, 'north');");
 * });
 * ```
 *
 * A column the order services come to write is added here, once. It never imports the app's `db`,
 * which it stands in for.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { afterAll } from "vite-plus/test";

import * as schema from "#lib/server/db/schema.ts";

const tables = `
	create table deletion_row (organization_id text, table_name text, "values" text);
	create table customer (id integer primary key, organization_id text not null);
	create table engineer (
		id integer primary key, organization_id text not null, name text not null,
		email text not null default '', phone text not null default '',
		specialty text not null default 'mechanical', region text not null default '',
		hourly_rate integer not null default 0, active integer not null default 1,
		hired_at text not null default '2020-01-01', user_id text
	);
	create table equipment (
		id integer primary key, organization_id text not null, customer_id integer not null
	);
	create table "order" (
		id integer primary key, organization_id text not null, number text not null,
		customer_id integer not null, engineer_id integer,
		type text not null, status text not null, priority text not null,
		description text not null, scheduled_for integer, scheduled_until integer,
		customer_reference text, purchase_number text, contact_name text, contact_phone text,
		contact_email text, planning_remarks text, customer_remarks text, external_id text,
		completed_at integer, labor_hours real not null default 0,
		created_at integer not null default (unixepoch())
	);
	create table order_colleague (
		organization_id text not null, order_id integer not null, engineer_id integer not null
	);
	create table order_unit (
		organization_id text not null, order_id integer not null, customer_id integer not null,
		equipment_id integer not null, position integer not null,
		primary key (order_id, equipment_id)
	);
	create unique index order_unit_order_position on order_unit (order_id, position);
	create table order_request (
		order_id integer primary key, organization_id text not null, user_id text,
		reporter_name text not null, reporter_locale text, decided_at integer, decided_by text,
		rejection_reason text, fault text, via text
	);
	create table order_signoff (
		order_id integer primary key, organization_id text not null, signer_name text,
		signature text, unsigned_reason text, engineer_name text, engineer_signature text, user_id text,
		signed_at integer not null
	);
	create table order_correction (
		order_id integer primary key, organization_id text not null, base text, revision text,
		actor text, proposal text, requested_at integer
	);
	create table order_approval (
		id integer primary key, organization_id text not null, order_id integer not null,
		operation text, actor text, intent text, revision text, signed integer not null,
		document text, accepted_at integer
	);
`;

/**
 * The spec's own database with what the statements in `seed` put in it, closed and removed after the
 * spec's last test. A file, not in memory: libsql gives a transaction a connection of its own, which
 * wouldn't see that.
 */
export async function openOrderFixture(seed: string) {
	const folder = mkdtempSync(join(tmpdir(), "order-spec-"));
	const client = createClient({ url: `file:${join(folder, "test.db")}` });
	afterAll(() => {
		client.close();
		rmSync(folder, { recursive: true, force: true });
	});
	await client.executeMultiple(tables + seed);
	return { db: drizzle(client, { schema }) };
}
