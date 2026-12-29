import { sql } from "drizzle-orm";
import fc from "fast-check";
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

test.each([
	[3, 1999, 5997],
	// Half a cent that floating point loses: 0.29 × 50 is 14.499999999999998.
	[0.29, 50, 15],
	[1.005, 200, 200],
	// A refund rounds like its charge.
	[0.29, -50, -15],
	[0.01, -10, 0],
	// Up to the maxima no cent is lost, just below and at half a cent.
	[MAX_QUANTITY, MAX_UNIT_PRICE, 90_000_000_000_000],
	[MAX_QUANTITY - 0.01, MAX_UNIT_PRICE - 49, 89_999_950_100_000],
	[MAX_QUANTITY - 0.01, MAX_UNIT_PRICE - 50, 89_999_949_100_001],
])("%d × %d is %d cents", checkAmount);

async function checkAmount(quantity: number, price: number, amount: number) {
	const row = await db.get<{ amount: number }>(
		sql`select ${lineAmountSql(sql`${quantity}`, sql`${price}`)} as amount`,
	);
	expect(lineAmount(quantity, price)).toBe(amount);
	expect(row.amount + 0).toBe(amount);
}

test("JavaScript and SQL round charges and refunds to the nearest cent, halves away from zero", async () => {
	const limit = MAX_QUANTITY * 100;
	await fc.assert(
		fc.asyncProperty(
			fc.integer({ min: -limit, max: limit }),
			fc.integer({ min: -MAX_UNIT_PRICE, max: MAX_UNIT_PRICE }),
			async (hundredths, price) => {
				// Round in exact hundredths of a cent, independently of both floating-point calculations.
				const product = BigInt(hundredths) * BigInt(price);
				const cents = (product + (product < 0n ? -50n : 50n)) / 100n;
				await checkAmount(hundredths / 100, price, Number(cents));
			},
		),
		{
			examples: [
				[0, 100],
				[57, 50],
				[115, 50],
				[-29, 50],
				[-29, -50],
				[150, -333],
				[1 - limit, MAX_UNIT_PRICE - 50],
			],
		},
	);
});
