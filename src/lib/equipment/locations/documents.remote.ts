import { and } from "drizzle-orm";

import { documentSchemas } from "#lib/document-schemas.ts";
import { id, omittableText } from "#lib/schema.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import { idInTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { equipmentLocation } from "#lib/server/db/schema.ts";
import { orNotFound } from "#lib/server/records.ts";
import { forAnyRole, forMembers } from "#lib/server/remote-functions.ts";

import { locationDocuments } from "../server/documents.ts";

export const getLocationDocuments = forAnyRole.query(id(), async (locationId) => {
	const seen = await visibleOrNone("location");
	orNotFound(
		await db
			.select({ id: equipmentLocation.id })
			.from(equipmentLocation)
			.where(and(idInTenant(equipmentLocation, locationId), seen)),
		m.equipment_location_not_found(),
	);
	return { locationId, documents: await locationDocuments.list(locationId) };
});

const schemas = documentSchemas({ locationId: id() }, { description: omittableText(2000) });

export const addDocument = forMembers.form(schemas.add, ({ locationId, file, ...said }) =>
	locationDocuments.add(locationId, said, file),
);

export const editDocument = forMembers.form(schemas.edit, ({ id: documentId, ...said }) =>
	locationDocuments.update(documentId, said),
);

export const deleteDocument = forMembers.form(schemas.remove, ({ id: documentId }) =>
	locationDocuments.remove(documentId),
);
