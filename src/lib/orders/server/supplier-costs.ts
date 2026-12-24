import { and, eq } from "drizzle-orm";

import { orderSubject } from "#lib/activity/index.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { currentTenant, idInTenant, inTenant } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { order, supplierCost } from "#lib/server/db/schema.ts";
import { deleteAndLog, orNotFound } from "#lib/server/records.ts";

import { orderByNumber } from "./lookup.ts";

const subject = (row: { id: number; reference: string }) => ({
	type: "order_purchase" as const,
	id: row.id,
	label: row.reference,
});
const costOf = async (tx: Transaction, key: number) =>
	orNotFound(
		await tx.query.supplierCost.findFirst({ where: idInTenant(supplierCost, key) }),
		m.orders_supplier_cost_missing(),
	);

export async function supplierCosts(number: string) {
	const { id } = await orderByNumber(number);
	const costs = await db
		.select()
		.from(supplierCost)
		.where(and(inTenant(supplierCost), eq(supplierCost.orderId, id)))
		.orderBy(supplierCost.id);
	return { id, costs, total: costs.reduce((sum, row) => sum + row.amount, 0) };
}

export async function save({
	number,
	id,
	...data
}: {
	number: string;
	id: number | null;
	reference: string;
	supplier: string;
	amount: number;
}) {
	const { organizationId } = currentTenant();
	await db.transaction(async (tx) => {
		const owner = await orderByNumber(number, (where) =>
			tx.query.order.findMany({ columns: { id: true, number: true }, where }),
		);
		const before = id ? await costOf(tx, id) : undefined;
		const [after] = before
			? await tx
					.update(supplierCost)
					.set(data)
					.where(and(idInTenant(supplierCost, before.id), eq(supplierCost.orderId, owner.id)))
					.returning()
			: await tx
					.insert(supplierCost)
					.values({ ...data, orderId: owner.id, organizationId })
					.returning();
		await recordActivity(tx, {
			action: before ? "updated" : "created",
			subject: subject(orNotFound(after, m.orders_supplier_cost_missing())),
			parent: orderSubject(owner),
			before,
			after,
		});
	});
}
export async function remove(id: number) {
	await db.transaction(async (tx) => {
		const row = await costOf(tx, id);
		const owner = orNotFound(
			await tx.query.order.findFirst({
				columns: { id: true, number: true },
				where: idInTenant(order, row.orderId),
			}),
			m.orders_supplier_cost_missing(),
		);
		await deleteAndLog(supplierCost, { tx, subject: subject(row), parent: orderSubject(owner) });
	});
}
