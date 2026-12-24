import { and, asc, eq } from "drizzle-orm";

import { changeOrNotFound, visible, visibleOrNone } from "#lib/server/access/index.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { currentTenant, idInTenant } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { equipmentLocation, locationDocument } from "#lib/server/db/schema.ts";
import { readDocument, serveDocument, sweepDocuments } from "#lib/server/files/documents.ts";
import { locationDocumentPrefix } from "#lib/server/files/keys.ts";
import { documentStore } from "#lib/server/files/photos.ts";
import { discardFiles, withStoredFiles } from "#lib/server/files/stored.ts";
import { deleteAndLog, orNotFound } from "#lib/server/records.ts";

const locationSubject = (place: { id: number; name: string }) => ({
	type: "location" as const,
	id: place.id,
	label: place.name,
});
async function locationOf(runner: Transaction, id: number) {
	const [found] = await runner
		.select({ id: equipmentLocation.id, name: equipmentLocation.name })
		.from(equipmentLocation)
		.where(idInTenant(equipmentLocation, id));
	return orNotFound(found, m.equipment_location_not_found());
}

interface DocumentFields {
	title: string;
	description: string | null;
}

export async function addLocationDocument(locationId: number, fields: DocumentFields, file: File) {
	await changeOrNotFound({ type: "location", id: locationId });
	const { toStore, filename } = await readDocument(file, fields.title, locationDocumentPrefix);
	return withStoredFiles(documentStore(), [toStore], ([stored]) =>
		db.transaction(async (tx) => {
			const place = await locationOf(tx, locationId);
			const { organizationId, user } = currentTenant();
			const [added] = await tx
				.insert(locationDocument)
				.values({
					...fields,
					...stored,
					organizationId,
					locationId: place.id,
					filename,
					userId: user.id,
				})
				.returning({ id: locationDocument.id });
			await recordActivity(tx, {
				action: "created",
				subject: { type: "location_document", id: added.id, label: fields.title },
				parent: locationSubject(place),
				after: fields,
			});
		}),
	);
}

async function documentToChange(tx: Transaction, id: number) {
	const theirs = orNotFound(
		await visible("location_document", "change"),
		m.equipment_documents_not_found(),
	);
	const [found] = await tx
		.select({
			id: locationDocument.id,
			locationId: locationDocument.locationId,
			title: locationDocument.title,
			description: locationDocument.description,
			objectKey: locationDocument.objectKey,
		})
		.from(locationDocument)
		.where(and(idInTenant(locationDocument, id), theirs));
	return orNotFound(found, m.equipment_documents_not_found());
}

export async function updateLocationDocument(id: number, fields: DocumentFields) {
	await db.transaction(async (tx) => {
		const found = await documentToChange(tx, id);
		await tx.update(locationDocument).set(fields).where(idInTenant(locationDocument, found.id));
		await recordActivity(tx, {
			action: "updated",
			subject: { type: "location_document", id: found.id, label: fields.title },
			parent: locationSubject(await locationOf(tx, found.locationId)),
			before: { title: found.title, description: found.description },
			after: fields,
		});
	});
}

export async function removeLocationDocument(id: number) {
	const objectKey = await db.transaction(async (tx) => {
		const found = await documentToChange(tx, id);
		await deleteAndLog(locationDocument, {
			tx,
			subject: { type: "location_document", id: found.id, label: found.title },
			parent: locationSubject(await locationOf(tx, found.locationId)),
		});
		return found.objectKey;
	});
	await discardFiles(documentStore(), [objectKey]);
}

export async function locationDocuments(locationId: number) {
	return db
		.select({
			id: locationDocument.id,
			title: locationDocument.title,
			description: locationDocument.description,
			contentType: locationDocument.contentType,
			size: locationDocument.size,
			filename: locationDocument.filename,
			createdAt: locationDocument.createdAt,
		})
		.from(locationDocument)
		.where(
			and(eq(locationDocument.locationId, locationId), await visibleOrNone("location_document")),
		)
		.orderBy(asc(locationDocument.title), asc(locationDocument.id));
}

export const sweepLocationDocuments = () => sweepDocuments("location_document");
export const serveLocationDocument = (id: string) => serveDocument("location_document", id);
