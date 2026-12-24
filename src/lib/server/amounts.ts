import { sql, type SQLWrapper } from "drizzle-orm";

/**
 * A line's amount in cents, in SQL: the twin of `lineAmount()` (`#lib/amounts.ts`), which rounds the
 * same way. SQLite's `round()` takes halves away from zero too. To add lines up, wrap it in `sum()`
 * in a `sql` template.
 */
export const lineAmountSql = (quantity: SQLWrapper, unitPrice: SQLWrapper) =>
	sql<number>`round(round(${quantity} * 100) * ${unitPrice} / 100)`.mapWith(Number);
