/**
 * The purchasing module's tables: the suppliers, what each material was last bought for and where,
 * and the purchase orders. They refer to the materials; nothing refers to them.
 */
import { index, integer, primaryKey, real, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { createdAt, day, moment, tenantRef, tenantTable } from "#lib/server/db/columns.ts";
import { material } from "#modules/materials/api/tables.server.ts";

import { purchaseStatuses } from "../model.ts";

export const supplier = tenantTable(
	"supplier",
	{
		name: text("name").notNull(),
		revision: integer("revision").notNull().default(1),
		contactName: text("contact_name"),
		email: text("email"),
		phone: text("phone"),
		address: text("address"),
		postalCode: text("postal_code"),
		city: text("city"),
		remarks: text("remarks"),
	},
	(table) => [uniqueIndex("supplier_name").on(table.organizationId, table.name)],
	{ referenced: true },
);

/** Where a material is bought, and for how much: the last purchase order's. */
export const materialSupplier = tenantTable(
	"material_supplier",
	{
		materialId: integer("material_id").notNull(),
		supplierId: integer("supplier_id").notNull(),
		/** In cents, for one of the material's unit. */
		unitCost: integer("unit_cost").notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.organizationId, table.materialId] }),
		index("material_supplier_supplier").on(table.organizationId, table.supplierId),
		tenantRef(table, table.materialId, material, { onDelete: "cascade" }),
		tenantRef(table, table.supplierId, supplier, { onDelete: "cascade" }),
	],
	{ key: "own" },
);

export const purchaseOrder = tenantTable(
	"purchase_order",
	{
		number: text("number").notNull(),
		revision: integer("revision").notNull().default(1),
		supplierId: integer("supplier_id").notNull(),
		status: text("status", { enum: purchaseStatuses }).notNull(),
		/** When the supplier says it comes. */
		expectedOn: day("expected_on"),
		reference: text("reference"),
		remarks: text("remarks"),
		orderedAt: moment("ordered_at"),
		createdAt: createdAt(),
	},
	(table) => [
		uniqueIndex("purchase_order_number").on(table.organizationId, table.number),
		index("purchase_order_status").on(table.organizationId, table.status),
		index("purchase_order_supplier").on(table.organizationId, table.supplierId),
		tenantRef(table, table.supplierId, supplier),
	],
	{ referenced: true },
);

export const purchaseLine = tenantTable(
	"purchase_line",
	{
		purchaseOrderId: integer("purchase_order_id").notNull(),
		materialId: integer("material_id").notNull(),
		/** In the material's unit. */
		quantity: real("quantity").notNull(),
		/** What came of it; its stock movements are in the materials' ledger. */
		received: real("received").notNull().default(0),
		/** In cents. */
		unitCost: integer("unit_cost").notNull(),
	},
	(table) => [
		index("purchase_line_order").on(table.organizationId, table.purchaseOrderId),
		index("purchase_line_material").on(table.organizationId, table.materialId),
		tenantRef(table, table.purchaseOrderId, purchaseOrder, { onDelete: "cascade" }),
		tenantRef(table, table.materialId, material),
	],
);
