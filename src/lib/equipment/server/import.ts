import { equipmentSubject } from "#lib/activity/index.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { currentTenant } from "#lib/server/auth/index.ts";
import type { Transaction } from "#lib/server/db/index.ts";
import { equipment, equipmentCategory } from "#lib/server/db/schema.ts";
import { nameTaken, nextPosition } from "#lib/server/records.ts";

/** Import a unit with a fresh QR code and no local warranty beyond its installation date. */
export async function importUnit(
	tx: Transaction,
	input: Pick<
		typeof equipment.$inferSelect,
		"customerId" | "siteId" | "serialNumber" | "manufacturer" | "model" | "installedAt" | "name"
	>,
	name: string,
) {
	const { organizationId } = currentTenant();
	const [unit] = await tx
		.insert(equipment)
		.values({
			...input,
			organizationId,
			categoryId: await importCategory(tx, name),
			warrantyUntil: input.installedAt,
			status: "needs_service",
		})
		.returning();
	await recordActivity(tx, { action: "created", subject: equipmentSubject(unit) });
	return unit.id;
}

export async function importCategory(tx: Transaction, name: string) {
	const { organizationId } = currentTenant();
	let category = await nameTaken(tx, equipmentCategory, name);
	if (!category) {
		[category] = await tx
			.insert(equipmentCategory)
			.values({ organizationId, name, position: await nextPosition(tx, equipmentCategory) })
			.returning();
		await recordActivity(tx, {
			action: "created",
			subject: { type: "equipment_category", id: category.id, label: name },
		});
	}
	return category.id;
}
