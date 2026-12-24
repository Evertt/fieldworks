/**
 * Purchase orders: a draft is written, ordered at the supplier (by mail if they want), and what
 * comes is taken into stock, in one go or in parts. Only a draft's contents change.
 */
import { and, asc, desc, eq, gt, sql } from "drizzle-orm";

import { startOfDay } from "#lib/dates.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import {
	currentTenant,
	idInTenant,
	idsInTenant,
	inTenant,
	sameTenant,
	tenantJoin,
} from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { inList, insertRows } from "#lib/server/db/parameters.ts";
import { afterCommit } from "#lib/server/db/serialize.ts";
import { sendMail } from "#lib/server/mail/index.ts";
import { nextNumber } from "#lib/server/numbering.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";
import { materialTurnover } from "#modules/materials/api/lines.server.ts";
import { formatQuantity, fitsUnit, roundQuantity } from "#modules/materials/api/quantity.ts";
import {
	deliveryPlaces,
	receiveDelivery,
	stockLevelSql,
} from "#modules/materials/api/stock.server.ts";
import { material } from "#modules/materials/api/tables.server.ts";

import type { PurchaseInput, ReceiptInput } from "../fields.ts";
import { outstanding, purchaseNumbering, type PurchaseStatus } from "../model.ts";
import { materialSupplier, purchaseLine, purchaseOrder, supplier } from "./schema.ts";

/** The most orders the list shows. */
const MOST = 200;

const subject = ({ id, number }: { id: number; number: string }) => ({
	type: "purchase_order" as const,
	id,
	label: number,
});

/** The tenant's purchase orders, the newest first, with what they cost and how much is to come. */
export const listPurchases = (statuses: readonly PurchaseStatus[]) =>
	db
		.select({
			id: purchaseOrder.id,
			number: purchaseOrder.number,
			status: purchaseOrder.status,
			expectedOn: purchaseOrder.expectedOn,
			reference: purchaseOrder.reference,
			supplier: supplier.name,
			total: sql<number>`coalesce(sum(cast((cast(round(${purchaseLine.quantity} * 100) as integer) * ${purchaseLine.unitCost} + 50) / 100 as integer)), 0)`,
			lines: sql<number>`count(${purchaseLine.id})`,
			open: sql<number>`count(case when ${purchaseLine.received} < ${purchaseLine.quantity} then 1 end)`,
		})
		.from(purchaseOrder)
		.innerJoin(...tenantJoin(supplier, purchaseOrder.supplierId))
		.leftJoin(purchaseLine, linesOf())
		.where(and(inTenant(purchaseOrder), inList(purchaseOrder.status, statuses)))
		.groupBy(purchaseOrder.id)
		.orderBy(desc(purchaseOrder.id))
		.limit(MOST);

const linesOf = () =>
	and(eq(purchaseLine.purchaseOrderId, purchaseOrder.id), sameTenant(purchaseLine, purchaseOrder));

/** Joins a material to where it was last bought. */
const boughtAt = () =>
	and(eq(materialSupplier.materialId, material.id), sameTenant(materialSupplier, material));

/** One purchase order by its number, with its supplier and lines; a 404 for another tenant's. */
export async function readPurchase(number: string) {
	const [found] = await db
		.select({ order: purchaseOrder, supplier })
		.from(purchaseOrder)
		.innerJoin(...tenantJoin(supplier, purchaseOrder.supplierId))
		.where(and(inTenant(purchaseOrder), eq(purchaseOrder.number, number)));
	const { order, supplier: from } = orNotFound(found, m.purchasing_not_found());
	const [lines, places] = await Promise.all([linesIn(db, order.id), deliveryPlaces()]);
	return { order, supplier: from, lines, places };
}

const linesIn = (runner: Pick<Transaction, "select">, purchaseOrderId: number) =>
	runner
		.select({
			id: purchaseLine.id,
			materialId: purchaseLine.materialId,
			quantity: purchaseLine.quantity,
			received: purchaseLine.received,
			unitCost: purchaseLine.unitCost,
			sku: material.sku,
			name: material.name,
			unit: material.unit,
		})
		.from(purchaseLine)
		.innerJoin(...tenantJoin(material, purchaseLine.materialId))
		.where(and(inTenant(purchaseLine), eq(purchaseLine.purchaseOrderId, purchaseOrderId)))
		.orderBy(asc(purchaseLine.id));

/** What the purchase form chooses from: the suppliers, and the materials with their last cost. */
export async function purchaseChoices() {
	const [suppliers, materials] = await Promise.all([
		db
			.select({ id: supplier.id, name: supplier.name })
			.from(supplier)
			.where(inTenant(supplier))
			.orderBy(asc(supplier.name)),
		db
			.select({
				id: material.id,
				sku: material.sku,
				name: material.name,
				unit: material.unit,
				supplierId: materialSupplier.supplierId,
				unitCost: materialSupplier.unitCost,
			})
			.from(material)
			.leftJoin(materialSupplier, boughtAt())
			.where(inTenant(material))
			.orderBy(asc(material.name)),
	]);
	return { suppliers, materials };
}

/** The materials running low or out that aren't on an open purchase order yet, the emptiest first. */
export async function toReorder() {
	const coming = db
		.select({ id: purchaseLine.materialId })
		.from(purchaseLine)
		.innerJoin(...tenantJoin(purchaseOrder, purchaseLine.purchaseOrderId))
		.where(
			and(
				inTenant(purchaseLine),
				inList(purchaseOrder.status, ["draft", "ordered"]),
				gt(purchaseLine.quantity, purchaseLine.received),
			),
		);
	return db
		.select({
			id: material.id,
			sku: material.sku,
			name: material.name,
			unit: material.unit,
			stock: material.stock,
			supplierId: materialSupplier.supplierId,
			supplier: supplier.name,
			unitCost: materialSupplier.unitCost,
		})
		.from(material)
		.leftJoin(materialSupplier, boughtAt())
		.leftJoin(...tenantJoin(supplier, materialSupplier.supplierId))
		.where(
			and(
				inTenant(material),
				inList(stockLevelSql(material.stock, material.unit), ["out", "low"]),
				sql`${material.id} not in ${coming}`,
			),
		)
		.orderBy(asc(material.stock), asc(material.name))
		.limit(MOST);
}

/**
 * What the materials used in `year` brought in, the most first, and what's left of it after what they
 * cost at the last purchase; `null` for one that was never bought here.
 */
export async function materialSales(year: number) {
	const first = new Temporal.PlainDate(year, 1, 1);
	const sold = await materialTurnover(startOfDay(first), startOfDay(first.add({ years: 1 })));
	if (!sold.length) return [];
	const catalog = await db
		.select({
			id: material.id,
			sku: material.sku,
			name: material.name,
			unit: material.unit,
			stock: material.stock,
			unitCost: materialSupplier.unitCost,
		})
		.from(material)
		.leftJoin(materialSupplier, boughtAt())
		.where(
			and(
				inTenant(material),
				inList(
					material.id,
					sold.map((row) => row.materialId),
				),
			),
		);
	const known = new Map(catalog.map((each) => [each.id, each]));
	return sold
		.flatMap(({ materialId, ...sales }) => {
			const each = known.get(materialId);
			if (!each) return [];
			const margin =
				each.unitCost === null
					? null
					: sales.turnover - Math.round((Math.round(sales.used * 100) * each.unitCost) / 100);
			return [{ ...each, ...sales, margin }];
		})
		.toSorted((a, b) => b.turnover - a.turnover || a.name.localeCompare(b.name));
}

async function find(tx: Transaction, id: number, status: PurchaseStatus) {
	const found = orNotFound(
		await tx.select().from(purchaseOrder).where(idInTenant(purchaseOrder, id)),
		m.purchasing_not_found(),
	);
	if (found.status !== status) throw new Refused(m.purchasing_changed({ number: found.number }));
	return found;
}

/** Writes a draft, or changes one. Answers its number. */
export const savePurchase = ({ id, revision, lines, ...fields }: PurchaseInput) =>
	db.transaction(async (tx) => {
		const { organizationId } = currentTenant();
		orNotFound(
			await tx
				.select({ id: supplier.id })
				.from(supplier)
				.where(idInTenant(supplier, fields.supplierId)),
			m.purchasing_supplier_not_found(),
		);
		const ids = [...new Set(lines.map((line) => line.materialId))];
		if (ids.length !== lines.length) throw new Refused(m.purchasing_material_twice());
		const known = await tx
			.select({ id: material.id, unit: material.unit })
			.from(material)
			.where(idsInTenant(material, ids));
		if (known.length !== ids.length) orNotFound(undefined, m.materials_not_found());

		for (const line of lines) {
			if (!Number.isSafeInteger(Math.round(line.quantity * 100) * line.unitCost + 50))
				throw new Refused(m.purchasing_too_large());
			const unit = known.find((item) => item.id === line.materialId)!.unit;
			if (!fitsUnit(line.quantity, unit) || roundQuantity(line.quantity) !== line.quantity)
				throw new Refused(unit === "pcs" ? m.materials_whole_pieces() : m.purchasing_precision());
		}
		const before = id ? await find(tx, id, "draft") : undefined;
		if (before && revision !== before.revision) throw new Refused(m.common_save_changed());
		const number =
			before?.number ??
			(await nextNumber(tx, {
				format: purchaseNumbering,
				table: purchaseOrder,
				column: purchaseOrder.number,
			}));
		const [saved] = before
			? await tx
					.update(purchaseOrder)
					.set({ ...fields, revision: before.revision + 1 })
					.where(idInTenant(purchaseOrder, before.id))
					.returning()
			: await tx
					.insert(purchaseOrder)
					.values({ ...fields, organizationId, number, status: "draft" })
					.returning();
		if (before) {
			await tx
				.delete(purchaseLine)
				.where(and(inTenant(purchaseLine), eq(purchaseLine.purchaseOrderId, saved.id)));
		}
		await insertRows(
			tx,
			purchaseLine,
			lines.map((line) => ({ ...line, organizationId, purchaseOrderId: saved.id })),
		);
		await recordActivity(tx, {
			action: before ? "updated" : "created",
			subject: subject(saved),
			...(before && { before, after: fields }),
		});
		return number;
	});

/**
 * Orders a draft at its supplier: from here on what comes is counted. With `mail`, the supplier gets
 * it by mail once it's saved. Remembers where its materials were bought, and for how much. Answers
 * whether the mail went out (true without one).
 */
export async function placePurchase(
	id: number,
	revision: number,
	supplierRevision: number,
	mail: boolean,
) {
	let delivered = true;
	await db.transaction(async (tx) => {
		const { organizationId, name } = currentTenant();
		const found = await find(tx, id, "draft");
		if (found.revision !== revision) throw new Refused(m.common_save_changed());
		const lines = await linesIn(tx, id);
		const [from] = await tx
			.select({ email: supplier.email, revision: supplier.revision })
			.from(supplier)
			.where(idInTenant(supplier, found.supplierId));
		if (from.revision !== supplierRevision) throw new Refused(m.common_save_changed());
		if (mail && !from.email) throw new Refused(m.purchasing_no_email());
		await tx
			.update(purchaseOrder)
			.set({ status: "ordered", revision: revision + 1, orderedAt: Temporal.Now.instant() })
			.where(idInTenant(purchaseOrder, id));
		for (const { materialId, unitCost } of lines) {
			const bought = { supplierId: found.supplierId, unitCost };
			await tx
				.insert(materialSupplier)
				.values({ organizationId, materialId, ...bought })
				.onConflictDoUpdate({
					target: [materialSupplier.organizationId, materialSupplier.materialId],
					set: bought,
				});
		}
		await recordActivity(tx, { action: "purchase_ordered", subject: subject(found) });
		if (!mail) return;
		const message = {
			to: from.email!,
			subject: m.purchasing_mail_subject({ number: found.number, company: name }),
			text: [
				m.purchasing_mail_text({ company: name }),
				lines
					.map((line) => `- ${formatQuantity(line.quantity, line.unit)} ${line.name} (${line.sku})`)
					.join("\n"),
				found.reference && `${m.purchasing_reference()}: ${found.reference}`,
				found.remarks,
			]
				.filter(Boolean)
				.join("\n\n"),
		};
		afterCommit(async () => {
			try {
				await sendMail(message);
			} catch (error) {
				delivered = false;
				console.error(error);
			}
		});
	});
	return delivered;
}

/** Takes what came of an order into stock. The order is received once nothing is to come. */
export const receivePurchase = ({ id, revision, locationId, lines }: ReceiptInput) =>
	db.transaction(async (tx) => {
		const found = await find(tx, id, "ordered");
		if (found.revision !== revision) throw new Refused(m.common_save_changed());
		if (new Set(lines.map((line) => line.lineId)).size !== lines.length)
			throw new Refused(m.purchasing_material_twice());
		const ordered = await linesIn(tx, id);
		const came = lines.filter((line) => line.quantity > 0);
		if (!came.length) throw new Refused(m.purchasing_nothing_came());
		for (const { lineId, quantity } of came) {
			const line = orNotFound(
				ordered.find((one) => one.id === lineId),
				m.purchasing_not_found(),
			);
			if (roundQuantity(quantity) !== quantity) throw new Refused(m.purchasing_precision());
			line.received = roundQuantity(line.received + quantity);
			await tx
				.update(purchaseLine)
				.set({ received: line.received })
				.where(idInTenant(purchaseLine, lineId));
			await receiveDelivery(tx, {
				materialId: line.materialId,
				quantity,
				locationId,
				note: found.number,
			});
		}
		const complete = ordered.every((line) => outstanding(line) === 0);
		await tx
			.update(purchaseOrder)
			.set({ revision: revision + 1, status: complete ? "received" : "ordered" })
			.where(idInTenant(purchaseOrder, id));
		await recordActivity(tx, {
			action: "purchase_received",
			subject: subject(found),
			...(complete && { before: { status: "ordered" }, after: { status: "received" } }),
		});
	});

/** Calls off an order: a draft, or what's still to come of one that was ordered. */
export const cancelPurchase = (id: number, revision: number) =>
	db.transaction(async (tx) => {
		const found = orNotFound(
			await tx.select().from(purchaseOrder).where(idInTenant(purchaseOrder, id)),
			m.purchasing_not_found(),
		);
		if (found.revision !== revision) throw new Refused(m.common_save_changed());
		if (found.status !== "draft" && found.status !== "ordered") {
			throw new Refused(m.purchasing_changed({ number: found.number }));
		}
		// What came already stays in stock: such an order ends as received.
		const some = (await linesIn(tx, id)).some((line) => line.received > 0);
		const status = some ? "received" : "cancelled";
		await tx
			.update(purchaseOrder)
			.set({ status, revision: revision + 1 })
			.where(idInTenant(purchaseOrder, id));
		await recordActivity(tx, {
			action: "updated",
			subject: subject(found),
			before: { status: found.status },
			after: { status },
		});
	});
