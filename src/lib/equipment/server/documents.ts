/**
 * The documents of units and of their locations (`defineDocuments()`). A unit's are its manual,
 * certificates, drawings and declaration of performance or CE declaration, served at
 * `/documents/<id>`; a location's its plans and instructions, at `/documents/location/<id>`.
 * Whoever may read the unit or location reads them (the access registry), the office changes them.
 */
import { equipmentSubject } from "#lib/activity/index.ts";
import { idInTenant } from "#lib/server/auth/index.ts";
import {
	equipment,
	equipmentDocument,
	equipmentLocation,
	locationDocument,
} from "#lib/server/db/schema.ts";
import { defineDocuments } from "#lib/server/files/documents.ts";
import { documentPrefix, locationDocumentPrefix } from "#lib/server/files/keys.ts";
import { orNotFound } from "#lib/server/records.ts";

export const unitDocuments = defineDocuments({
	type: "equipment_document",
	table: equipmentDocument,
	prefix: documentPrefix,
	parent: {
		type: "equipment",
		key: "equipmentId",
		find: async (tx, id) => {
			const found = await tx
				.select({ id: equipment.id, serialNumber: equipment.serialNumber })
				.from(equipment)
				.where(idInTenant(equipment, id));
			return equipmentSubject(orNotFound(found, m.equipment_not_found()));
		},
	},
	fields: ["kind"],
	cached: true,
});

export const locationDocuments = defineDocuments({
	type: "location_document",
	table: locationDocument,
	prefix: locationDocumentPrefix,
	parent: {
		type: "location",
		key: "locationId",
		find: async (tx, id) => {
			const found = await tx
				.select({ label: equipmentLocation.name })
				.from(equipmentLocation)
				.where(idInTenant(equipmentLocation, id));
			const { label } = orNotFound(found, m.equipment_location_not_found());
			return { type: "location", id, label };
		},
	},
	fields: ["description"],
});
