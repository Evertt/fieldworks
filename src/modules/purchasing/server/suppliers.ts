/** Whom the tenant buys from. */
import { and, asc, eq, sql } from "drizzle-orm";

import { editVersion } from "#lib/server/activity/version.ts";
import { idInTenant, inTenant, sameTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { nameTaken, orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";
import { saveAndLog } from "#lib/server/save.ts";

import type { SupplierInput } from "../fields.ts";
import { purchaseOrder, supplier } from "./schema.ts";

/** The tenant's suppliers by name, with how many orders each has had. */
export const suppliers = () =>
	db
		.select({
			id: supplier.id,
			version: editVersion("supplier", supplier.id),
			name: supplier.name,
			contactName: supplier.contactName,
			email: supplier.email,
			phone: supplier.phone,
			address: supplier.address,
			postalCode: supplier.postalCode,
			city: supplier.city,
			remarks: supplier.remarks,
			orders: sql<number>`count(${purchaseOrder.id})`,
		})
		.from(supplier)
		.leftJoin(
			purchaseOrder,
			and(eq(purchaseOrder.supplierId, supplier.id), sameTenant(purchaseOrder, supplier)),
		)
		.where(inTenant(supplier))
		.groupBy(supplier.id)
		.orderBy(asc(supplier.name));

/** Adds a supplier, or changes the tenant's supplier `id`. */
export const saveSupplier = ({ id, version, email, ...input }: SupplierInput) =>
	db.transaction(async (tx) => {
		const values = { ...input, email: email || null };
		const taken = await nameTaken(tx, supplier, input.name, { except: id ?? undefined });
		if (taken) {
			throw new Refused({
				path: ["name"],
				message: m.purchasing_supplier_taken({ name: taken.name }),
			});
		}
		const before = id
			? orNotFound(
					await tx.select().from(supplier).where(idInTenant(supplier, id)),
					m.purchasing_supplier_not_found(),
				)
			: undefined;
		await saveAndLog(tx, supplier, {
			before,
			values,
			version,
			type: "supplier",
			label: input.name,
		});
	});
