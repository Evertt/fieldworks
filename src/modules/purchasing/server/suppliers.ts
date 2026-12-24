/** Whom the tenant buys from. */
import { and, asc, eq, sql } from "drizzle-orm";

import { recordActivity } from "#lib/server/activity/index.ts";
import { currentTenant, idInTenant, inTenant, sameTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { nameTaken, orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";

import type { SupplierInput } from "../fields.ts";
import { purchaseOrder, supplier } from "./schema.ts";

/** The tenant's suppliers by name, with how many orders each has had. */
export const suppliers = () =>
	db
		.select({
			id: supplier.id,
			revision: supplier.revision,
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
export const saveSupplier = ({ id, revision, email, ...input }: SupplierInput) =>
	db.transaction(async (tx) => {
		const { organizationId } = currentTenant();
		const values = { ...input, email: email || null };
		const taken = await nameTaken(tx, supplier, input.name, { except: id ?? undefined });
		if (taken) {
			throw new Refused({
				path: ["name"],
				message: m.purchasing_supplier_taken({ name: taken.name }),
			});
		}
		if (id) {
			const before = orNotFound(
				await tx.select().from(supplier).where(idInTenant(supplier, id)),
				m.purchasing_supplier_not_found(),
			);
			if (revision !== before.revision) throw new Refused(m.common_save_changed());
			await tx
				.update(supplier)
				.set({ ...values, revision: revision + 1 })
				.where(idInTenant(supplier, id));
			await recordActivity(tx, {
				action: "updated",
				subject: { type: "supplier", id, label: input.name },
				before,
				after: values,
			});
			return;
		}
		const [made] = await tx
			.insert(supplier)
			.values({ ...values, organizationId })
			.returning({ id: supplier.id });
		await recordActivity(tx, {
			action: "created",
			subject: { type: "supplier", id: made.id, label: input.name },
		});
	});
