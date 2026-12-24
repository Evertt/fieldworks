import { and } from "drizzle-orm";
import * as v from "valibot";

import { MAX_DOCUMENT_TITLE } from "#lib/documents.ts";
import { id, omittableText, text, textMax } from "#lib/schema.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import { idInTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { equipmentLocation } from "#lib/server/db/schema.ts";
import { orNotFound } from "#lib/server/records.ts";
import { forAnyRole, forMembers } from "#lib/server/remote-functions.ts";

import {
	addLocationDocument,
	removeLocationDocument,
	locationDocuments,
	updateLocationDocument,
} from "../server/location-documents.ts";

export const getLocationDocuments = forAnyRole.query(id(), async (locationId) => {
	const seen = await visibleOrNone("location");
	orNotFound(
		await db
			.select({ id: equipmentLocation.id })
			.from(equipmentLocation)
			.where(and(idInTenant(equipmentLocation, locationId), seen)),
		m.equipment_location_not_found(),
	);
	return { locationId, documents: await locationDocuments(locationId) };
});

const fields = {
	title: v.pipe(text(m.equipment_documents_title_required), textMax(MAX_DOCUMENT_TITLE)),
	description: omittableText(2000),
};

export const addDocument = forMembers.form(
	v.object({ locationId: id(), ...fields, file: v.file(m.equipment_documents_file_required) }),
	async ({ locationId, file, ...document }) => {
		await addLocationDocument(locationId, document, file);
	},
);

export const editDocument = forMembers.form(v.object({ id: id(), ...fields }), async (input) => {
	const { id: documentId, ...document } = input;
	await updateLocationDocument(documentId, document);
});

export const deleteDocument = forMembers.form(
	v.object({ id: id() }),
	async ({ id: documentId }) => {
		await removeLocationDocument(documentId);
	},
);
