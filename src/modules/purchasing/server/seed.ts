import { asc, eq } from "drizzle-orm";

import { formatCode } from "#lib/numbering.ts";
import { today } from "#lib/server/db/seed/clock.ts";
import { defineSeed } from "#lib/server/db/seed/module-seed.ts";
import { toDay, toMoment } from "#lib/server/db/seed/temporal.ts";
import { material } from "#modules/materials/api/tables.server.ts";

import { purchaseNumbering } from "../model.ts";
import { materialSupplier, purchaseLine, purchaseOrder, supplier } from "./schema.ts";

/** Two suppliers, who sold every material, an order on its way and a draft. */
export default defineSeed({
	async run({ tx, tenants, log }) {
		const day = toDay(today);
		for (const { id: organizationId } of tenants) {
			const catalog = await tx
				.select({ id: material.id, unitPrice: material.unitPrice })
				.from(material)
				.where(eq(material.organizationId, organizationId))
				.orderBy(asc(material.id));
			if (catalog.length < 4) continue;
			const [parts, fasteners] = await tx
				.insert(supplier)
				.values([
					{
						organizationId,
						name: "Van Dijk Technische Groothandel",
						contactName: "Ria van Dijk",
						email: "verkoop@vandijk.example",
						phone: "030-5550142",
						address: "Industrieweg 18",
						postalCode: "3542 AD",
						city: "Utrecht",
					},
					{
						organizationId,
						name: "Bevestigingscentrale Oost",
						contactName: "Tom Willems",
						email: "orders@bevestiging.example",
						phone: "038-5550187",
						address: "Rechterland 5",
						postalCode: "8024 AH",
						city: "Zwolle",
					},
				])
				.returning({ id: supplier.id });
			const cost = (unitPrice: number) => Math.round(unitPrice * 0.65);
			for (const [i, { id, unitPrice }] of catalog.entries()) {
				await tx.insert(materialSupplier).values({
					organizationId,
					materialId: id,
					supplierId: i % 3 ? parts.id : fasteners.id,
					unitCost: cost(unitPrice),
				});
			}
			for (const [i, status] of (["ordered", "draft"] as const).entries()) {
				const [order] = await tx
					.insert(purchaseOrder)
					.values({
						organizationId,
						number: formatCode(purchaseNumbering, i + 1, day.year),
						supplierId: i ? fasteners.id : parts.id,
						status,
						expectedOn: day.add({ days: 3 + i * 4 }),
						orderedAt: i ? null : toMoment(today),
					})
					.returning();
				await tx.insert(purchaseLine).values(
					catalog.slice(i * 2, i * 2 + 2).map(({ id, unitPrice }) => ({
						organizationId,
						purchaseOrderId: order.id,
						materialId: id,
						quantity: 10,
						unitCost: cost(unitPrice),
					})),
				);
				log([
					{
						organizationId,
						subjectType: "purchase_order",
						subjectId: String(order.id),
						subjectLabel: order.number,
						action: i ? "created" : "purchase_ordered",
						userName: "",
						createdAt: toMoment(today),
					},
				]);
			}
		}
	},
});
