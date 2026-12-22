import { equipmentSubject } from "#lib/activity/index.ts";
import type { EquipmentStatus } from "#lib/models.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { idInTenant } from "#lib/server/auth/index.ts";
import { equipment } from "#lib/server/db/schema.ts";
import { orNotFound } from "#lib/server/records.ts";
import { defineOperation } from "#lib/server/undo/operation.ts";

export const unitStatus = defineOperation<
	{ id: number; to: EquipmentStatus },
	{ status: EquipmentStatus }
>({
	name: "equipment.status",
	type: "equipment",
	async apply(tx, { id, to }) {
		const where = idInTenant(equipment, id);
		const unit = orNotFound(
			await tx
				.select({
					id: equipment.id,
					status: equipment.status,
					serialNumber: equipment.serialNumber,
				})
				.from(equipment)
				.where(where),
			m.equipment_not_found(),
		);
		if (unit.status === to) return;
		await tx.update(equipment).set({ status: to }).where(where);
		const subject = equipmentSubject(unit);
		await recordActivity(tx, { action: "updated", subject, before: unit, after: { status: to } });
		return { subject, state: { status: unit.status }, undoable: true };
	},
	async undo(tx, { subject, state }) {
		orNotFound(
			await tx
				.update(equipment)
				.set(state)
				.where(idInTenant(equipment, Number(subject.id)))
				.returning({ id: equipment.id }),
			m.equipment_not_found(),
		);
	},
});
