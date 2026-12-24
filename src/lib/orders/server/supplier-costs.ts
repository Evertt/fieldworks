import { and, eq, getTableColumns } from "drizzle-orm";

import { orderSubject } from "#lib/activity/index.ts";
import { editVersion } from "#lib/server/activity/version.ts";
import { idInTenant, inTenant } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { order, supplierCost } from "#lib/server/db/schema.ts";
import { deleteAndLog, orNotFound } from "#lib/server/records.ts";
import { saveAndLog } from "#lib/server/save.ts";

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
		.select({
			...getTableColumns(supplierCost),
			version: editVersion("order_purchase", supplierCost.id),
		})
		.from(supplierCost)
		.where(and(inTenant(supplierCost), eq(supplierCost.orderId, id)))
		.orderBy(supplierCost.id);
	return { id, costs, total: costs.reduce((sum, row) => sum + row.amount, 0) };
}

export async function save({
	number,
	id,
	version,
	...data
}: {
	version?: number;
	number: string;
	id: number | null;
	reference: string;
	supplier: string;
	amount: number;
}) {
	await db.transaction(async (tx) => {
		const owner = await orderByNumber(number, (where) =>
			tx.query.order.findMany({ columns: { id: true, number: true }, where }),
		);
		const before = id ? await costOf(tx, id) : undefined;
		if (before && before.orderId !== owner.id)
			orNotFound(undefined, m.orders_supplier_cost_missing());
		await saveAndLog(tx, supplierCost, {
			before,
			version,
			values: { ...data, orderId: owner.id },
			type: "order_purchase",
			label: data.reference,
			parent: orderSubject(owner),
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
