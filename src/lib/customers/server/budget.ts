import { and, asc, eq, gte, isNull, lt, ne, or } from "drizzle-orm";

import { customerSubject } from "#lib/activity/index.ts";
import { startOfDay } from "#lib/dates.ts";
import { doneOrderStatuses, engineerWorkStatuses, isDoneOrder } from "#lib/models.ts";
import { priceOrders, withUnitIds } from "#lib/orders/server/index.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { currentTenant, idInTenant, inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { annualBudget, customer, engineer, equipment, order } from "#lib/server/db/schema.ts";
import { collect } from "#lib/server/extensions.ts";
import { orNotFound } from "#lib/server/records.ts";

import { annualFees } from "../extensions.ts";
import { customerByCode } from "./lookup.ts";

/** Count cycle boundaries directly in calendar months. A manual date is a one-off forecast. */
export function dueIn(
	year: number,
	unit: {
		installedAt: Temporal.PlainDate;
		replacementMonths: number | null;
		replaceOn: Temporal.PlainDate | null;
	},
) {
	if (unit.replaceOn) return unit.replaceOn.year === year ? 1 : 0;
	const months = unit.replacementMonths;
	if (!months || months < 0) return null;
	const january = (year - unit.installedAt.year) * 12 + 1 - unit.installedAt.month;
	const through = (offset: number) => Math.max(0, Math.floor(offset / months));
	return through(january + 11) - through(january - 1);
}

async function replacementCosts(year: number, customerId: number | null) {
	const units = await db
		.select({
			id: equipment.id,
			serial: equipment.serialNumber,
			model: equipment.model,
			installedAt: equipment.installedAt,
			replaceOn: equipment.replaceOn,
			replacementMonths: equipment.replacementMonths,
			price: equipment.price,
		})
		.from(equipment)
		.where(
			and(
				inTenant(equipment),
				ne(equipment.status, "decommissioned"),
				customerId === null ? undefined : eq(equipment.customerId, customerId),
			),
		)
		.orderBy(asc(equipment.serialNumber));
	const due = [];
	let cost = 0,
		unknown = 0;
	for (const unit of units) {
		const count = dueIn(year, unit);
		if (count === null) {
			unknown++;
			continue;
		}
		if (!count) continue;
		const amount = unit.price === null ? null : unit.price * count;
		if (amount === null) unknown++;
		else cost += amount;
		due.push({ id: unit.id, serial: unit.serial, model: unit.model, count, amount });
	}
	return { due, cost, unknown };
}

async function workCosts(
	customerId: number | null,
	start: Temporal.Instant,
	end: Temporal.Instant,
) {
	const work = await db
		.select({
			id: order.id,
			type: order.type,
			status: order.status,
			createdAt: order.createdAt,
			laborHours: order.laborHours,
			hourlyRate: engineer.hourlyRate,
		})
		.from(order)
		.leftJoin(...tenantJoin(engineer, order.engineerId))
		.where(
			and(
				inTenant(order),
				customerId === null ? undefined : eq(order.customerId, customerId),
				or(
					and(
						inList(order.status, doneOrderStatuses),
						gte(order.completedAt, start),
						lt(order.completedAt, end),
					),
					and(
						inList(order.status, engineerWorkStatuses),
						gte(order.scheduledFor, start),
						lt(order.scheduledFor, end),
					),
				),
			),
		);
	const prices = await priceOrders(await withUnitIds(work));
	let completed = 0,
		planned = 0;
	for (const [i, row] of work.entries()) {
		if (isDoneOrder(row.status)) completed += prices[i].total;
		else planned += prices[i].total;
	}
	return { completed, planned };
}

export async function forecast({ year, code }: { year: number; code: string | null }) {
	const owner =
		code === null
			? null
			: await customerByCode(code, { id: customer.id, code: customer.code, name: customer.name });
	const customerId = owner?.id ?? null;
	const from = Temporal.PlainDate.from({ year, month: 1, day: 1 });
	const next = from.add({ years: 1 });
	const [limits, fees, replacements, work] = await Promise.all([
		db
			.select({
				customerId: annualBudget.customerId,
				amount: annualBudget.amount,
				maintenance: annualBudget.maintenance,
			})
			.from(annualBudget)
			.where(
				and(
					inTenant(annualBudget),
					eq(annualBudget.year, year),
					customerId === null ? undefined : eq(annualBudget.customerId, customerId),
				),
			),
		collect(annualFees, { customerId, period: { from, to: next.subtract({ days: 1 }) } }),
		replacementCosts(year, customerId),
		workCosts(customerId, startOfDay(from), startOfDay(next)),
	]);
	const scope = limits.find((row) => row.customerId === customerId);
	const amount = scope?.amount ?? null;
	const maintenance = scope?.maintenance ?? 0;
	// Customer limits never inflate the company limit. Their forecast costs do roll up.
	const other = limits.reduce(
		(total, row) => (row.customerId === customerId ? total : total + row.maintenance),
		0,
	);
	const contracts = fees.reduce((sum, cost) => sum + cost, 0);
	const total = contracts + maintenance + other + replacements.cost + work.completed + work.planned;
	return {
		owner,
		year,
		amount,
		maintenance,
		other,
		contracts,
		replacements,
		...work,
		total,
		remaining: amount === null ? null : amount - total,
	};
}

export async function saveLimit({
	year,
	customerId,
	...fields
}: {
	year: number;
	customerId: number | null;
	amount: number | null;
	maintenance: number;
}) {
	const { organizationId } = currentTenant();
	return db.transaction(async (tx) => {
		const owner =
			customerId === null
				? null
				: orNotFound(
						await tx
							.select({ id: customer.id, code: customer.code })
							.from(customer)
							.where(idInTenant(customer, customerId)),
						m.customers_not_found(),
					);
		const [before] = await tx
			.select()
			.from(annualBudget)
			.where(
				and(
					inTenant(annualBudget),
					eq(annualBudget.year, year),
					customerId === null
						? isNull(annualBudget.customerId)
						: eq(annualBudget.customerId, customerId),
				),
			);
		const [row] = before
			? await tx
					.update(annualBudget)
					.set(fields)
					.where(idInTenant(annualBudget, before.id))
					.returning()
			: await tx
					.insert(annualBudget)
					.values({ organizationId, year, customerId, ...fields })
					.returning();
		await recordActivity(tx, {
			action: before ? "updated" : "created",
			subject: { type: "annual_budget", id: row.id, label: String(year) },
			...(owner && { parent: customerSubject(owner) }),
			before,
			after: fields,
		});
		return { year, code: owner?.code ?? null };
	});
}
