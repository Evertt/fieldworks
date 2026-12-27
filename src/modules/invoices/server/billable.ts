/**
 * What a customer can be billed for: their completed orders, priced by `priceOrders()` like
 * everywhere else, and what the tenant's other modules offer through `invoices.billableItems`
 * (`../api/extensions.ts`, e.g. a contract's monthly fees). Either is billed while it's on an
 * invoice that isn't void: on a draft, or sent or paid. Issuing an invoice marks its orders
 * invoiced; voiding a sent one puts them back. Making the invoice is in `./invoices.ts`, the rules
 * in `../invoice.ts`.
 */
import { and, asc, eq, ne, notExists, or, type SQL } from "drizzle-orm";

import type { BillableItem, BillingPeriod } from "#lib/billing.ts";
import { currentDay } from "#lib/dates.ts";
import { priceOrders, withUnitIds, refusePendingInvoice } from "#lib/orders/server/index.ts";
import { inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { engineer, importRecord, order, orderCorrection } from "#lib/server/db/schema.ts";
import { collect } from "#lib/server/extensions.ts";

import { billableItems } from "../api/extensions.ts";
import { itemLine, type LineDraft, orderLines } from "../invoice.ts";
import { invoice, invoiceLine } from "./schema.ts";
import { settingsOf } from "./settings.ts";

/** A completed order that can be billed, with the lines it becomes. */
export interface BillableOrder {
	id: number;
	customerId: number;
	number: string;
	description: string;
	completedAt: Temporal.Instant | null;
	lines: LineDraft[];
	total: number;
	/** Why it can't be billed yet: what of its price isn't known (`OrderCost.open`). None if it can. */
	open: string | null;
}

/**
 * What an order's line says under it: what its price is made of, "Materials and labour" from the
 * costs the tenant's modules add, or "Labour" when there are none. Stored, so in the language of
 * whoever bills it.
 */
const orderLineDetail = (costs: readonly { label: string }[]) =>
	costs.length
		? m.invoices_line_costs_labour({ costs: costs.map((cost) => cost.label).join(", ") })
		: m.invoices_line_labour();

/** The tenant's orders that `where` keeps, oldest first, priced, with the lines they become. */
async function pricedOrders(where: SQL | undefined): Promise<BillableOrder[]> {
	const rows = await db
		.select({
			id: order.id,
			customerId: order.customerId,
			number: order.number,
			description: order.description,
			type: order.type,
			status: order.status,
			createdAt: order.createdAt,
			completedAt: order.completedAt,
			laborHours: order.laborHours,
			hourlyRate: engineer.hourlyRate,
		})
		.from(order)
		.leftJoin(...tenantJoin(engineer, order.engineerId))
		.where(and(inTenant(order), where))
		.orderBy(asc(order.completedAt), asc(order.number));

	const prices = await priceOrders(await withUnitIds(rows));
	return rows.map((row, i) => ({
		id: row.id,
		customerId: row.customerId,
		number: row.number,
		description: row.description,
		completedAt: row.completedAt,
		lines: orderLines(row, prices[i], orderLineDetail(prices[i].costs)),
		total: prices[i].total,
		open: prices[i].costs.find((cost) => cost.open)?.open ?? null,
	}));
}

/** The customer's completed orders that aren't on an invoice yet. */
const billableOrders = (customerId: number) =>
	pricedOrders(
		and(
			eq(order.customerId, customerId),
			eq(order.status, "completed"),
			notExists(
				db
					.select({ id: orderCorrection.orderId })
					.from(orderCorrection)
					.where(and(inTenant(orderCorrection), eq(orderCorrection.orderId, order.id))),
			),
			notExists(
				db
					.select({ id: invoiceLine.id })
					.from(invoiceLine)
					.innerJoin(...tenantJoin(invoice, invoiceLine.invoiceId))
					.where(
						and(
							inTenant(invoiceLine),
							eq(invoiceLine.orderId, order.id),
							ne(invoice.status, "void"),
						),
					),
			),
		),
	);

/** The lines of `ids` that were imported from another system, which bill amounts agreed there. */
async function importedLines(ids: number[]) {
	const rows = await db
		.select({ locator: importRecord.locator })
		.from(importRecord)
		.where(
			and(
				inTenant(importRecord),
				eq(importRecord.target, "invoice_line"),
				// As the importer writes them (`scripts/my24/plan.ts`).
				inList(
					importRecord.locator,
					ids.map((id) => JSON.stringify({ id })),
				),
			),
		);
	return new Set(rows.map((row) => (JSON.parse(row.locator) as { id: number }).id));
}

/** An order that costs something else now than its lines on a draft say: `billed`, before VAT. */
export type ChangedOrder = BillableOrder & { billed: number };

/**
 * The orders on a draft (its `lines`) that cost something else now than when they were put on it,
 * e.g. by a part or hours added later, or a changed rate. Not those with imported lines, or whose
 * amounts were kept at what they cost now (`keptTotal`).
 */
export async function changedOrders(
	lines: readonly {
		id: number;
		orderId: number | null;
		amount: number;
		keptTotal: number | null;
	}[],
): Promise<ChangedOrder[]> {
	const billed = new Map<number, number>();
	for (const { orderId, amount } of lines)
		if (orderId) billed.set(orderId, (billed.get(orderId) ?? 0) + amount);
	if (!billed.size) return [];
	const orders = await pricedOrders(inList(order.id, [...billed.keys()]));
	const changed = orders.flatMap((now) => {
		const before = billed.get(now.id)!;
		const kept = lines.find((line) => line.orderId === now.id)!.keptTotal;
		return before === now.total || kept === now.total ? [] : [{ ...now, billed: before }];
	});
	if (!changed.length) return [];
	const imported = await importedLines(lines.map((line) => line.id));
	const agreed = new Set(lines.filter((line) => imported.has(line.id)).map((line) => line.orderId));
	return changed.filter((each) => !agreed.has(each.id));
}

/** Of `references`, the ones on the tenant's invoices that aren't void. */
async function billedReferences(references: string[]) {
	if (!references.length) return new Set<string>();
	const rows = await db
		.select({ source: invoiceLine.source })
		.from(invoiceLine)
		.innerJoin(...tenantJoin(invoice, invoiceLine.invoiceId))
		.where(
			and(
				inTenant(invoiceLine),
				inList(invoiceLine.source, references),
				ne(invoice.status, "void"),
			),
		);
	return new Set(rows.map((row) => row.source));
}

/**
 * What the tenant's modules offer the customer for in `period`, by date: the one place
 * `invoices.billableItems` is asked.
 */
export async function offeredItems(
	customerId: number,
	period: BillingPeriod,
	enabled?: readonly string[],
): Promise<BillableItem[]> {
	const answers = await collect(billableItems, { customerId, period }, enabled);
	return answers.flat().sort((a, b) => Temporal.PlainDate.compare(a.date, b.date));
}

/** The modules' items for the customer that are due by `at` and not billed yet. */
async function unbilledItems(customerId: number, at: Temporal.PlainDate): Promise<BillableItem[]> {
	const settings = await settingsOf();
	const items = await offeredItems(customerId, { from: settings.billFrom, until: at });
	const done = await billedReferences(items.map((item) => item.reference));
	return items.filter((item) => !done.has(item.reference));
}

/** What the customer can be billed for now: completed orders and other modules' items. */
/** `at` is a day: today, the user's, by default. */
export async function billableFor(customerId: number, at = currentDay()) {
	const [orders, items] = await Promise.all([
		billableOrders(customerId),
		unbilledItems(customerId, at),
	]);
	return { orders, items };
}

/**
 * The lines for the chosen orders and items of what the customer can be billed for. Lists what
 * was chosen but can't be billed (another tenant's or customer's, not completed, already billed,
 * or made up), and the chosen orders whose price isn't known yet (`openOrders`).
 */
export async function linesFor(customerId: number, orderIds: number[], references: string[]) {
	const { orders, items } = await billableFor(customerId);
	const chosenOrders = orders.filter((o) => orderIds.includes(o.id));
	const chosenItems = items.filter((item) => references.includes(item.reference));
	return {
		lines: [...chosenOrders.flatMap((o) => o.lines), ...chosenItems.map(itemLine)],
		unknownOrders: orderIds.filter((id) => !chosenOrders.some((o) => o.id === id)),
		openOrders: chosenOrders.flatMap(({ number, open }) => (open ? [{ number, why: open }] : [])),
		unknownItems: references.filter((ref) => !chosenItems.some((item) => item.reference === ref)),
	};
}

/**
 * Inside a transaction: which of `lines` are billed meanwhile (by another request that got there
 * first), as order ids and references. Empty if none.
 */
export async function alreadyBilled(
	tx: Transaction,
	lines: Pick<LineDraft, "orderId" | "source">[],
) {
	const orderIds = [...new Set(lines.flatMap((line) => (line.orderId ? [line.orderId] : [])))];
	const sources = lines.flatMap((line) => (line.source ? [line.source] : []));
	if (!orderIds.length && !sources.length) return [];
	await refusePendingInvoice(tx, orderIds);
	return tx
		.select({ orderId: invoiceLine.orderId, source: invoiceLine.source })
		.from(invoiceLine)
		.innerJoin(...tenantJoin(invoice, invoiceLine.invoiceId))
		.where(
			and(
				inTenant(invoiceLine),
				ne(invoice.status, "void"),
				or(
					orderIds.length ? inList(invoiceLine.orderId, orderIds) : undefined,
					sources.length ? inList(invoiceLine.source, sources) : undefined,
				),
			),
		);
}
