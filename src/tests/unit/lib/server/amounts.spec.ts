import { sql } from "drizzle-orm";
import { expect, test, vi } from "vite-plus/test";

import { lineAmount, MAX_QUANTITY, MAX_UNIT_PRICE } from "#lib/amounts.ts";
import { lineAmountSql } from "#lib/server/amounts.ts";
import { db } from "#lib/server/db/index.ts";

// An empty in-memory database: only its arithmetic counts.
vi.mock("#lib/server/db/index.ts", async () => {
	const { createClient } = await import("@libsql/client");
	const { drizzle } = await import("drizzle-orm/libsql");
	return { db: drizzle(createClient({ url: ":memory:" })) };
});

/** Quantity, unit price in cents, and what it comes to. */
const cases = [
	[3, 1250, 3750],
	[0, 100, 0],
	[2.5, 1999, 4998],
	[0.33, 100, 33],
	[1.5, 3, 5],
	// Half a cent that floating point loses: 0.29 × 50 is 14.499999999999998.
	[0.29, 50, 15],
	[0.57, 50, 29],
	[1.15, 50, 58],
	[1.005, 200, 200],
	// A refund rounds like its charge.
	[0.29, -50, -15],
	[-0.29, 50, -15],
	[1.5, -333, -500],
	[0.01, -10, 0],
	// Up to the maxima no cent is lost, just below and at half a cent.
	[MAX_QUANTITY, MAX_UNIT_PRICE, 90_000_000_000_000],
	[MAX_QUANTITY - 0.01, MAX_UNIT_PRICE - 49, 89_999_950_100_000],
	[MAX_QUANTITY - 0.01, MAX_UNIT_PRICE - 50, 89_999_949_100_001],
	[0.01 - MAX_QUANTITY, MAX_UNIT_PRICE - 50, -89_999_949_100_001],
] as const;

test.each(cases)("%d × %d is %d, in JavaScript and in SQL", async (quantity, price, amount) => {
	expect(lineAmount(quantity, price)).toBe(amount);
	const row = await db.get<{ amount: number }>(
		sql`select ${lineAmountSql(sql`${quantity}`, sql`${price}`)} as amount`,
	);
	expect(row.amount + 0).toBe(amount);
});

test("both agree on every quantity to 5.00 at every price to a euro", async () => {
	const rows = await db.all<{ quantity: number; price: number; amount: number }>(sql`
		with recursive n(i) as (select 1 union all select i + 1 from n where i < 500)
		select q.i / 100.0 as quantity, p.i as price,
			${lineAmountSql(sql`(q.i / 100.0)`, sql`p.i`)} as amount
		from n q join n p on p.i <= 100`);
	expect(rows).toHaveLength(50_000);
	expect(rows.filter((row) => lineAmount(row.quantity, row.price) !== row.amount)).toEqual([]);
});
