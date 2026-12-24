/**
 * A unit's documents (`equipment_document`): its manual, certificates, drawings, its declaration of
 * performance or CE declaration. The office uploads, renames and deletes them; whoever may read the
 * unit reads them (the access registry's `equipment_document`, a part of `equipment`: the office,
 * every engineer, the customer's contacts who see the unit's site), at `/documents/<id>`
 * (`serveUnitDocument()`), never at a public URL. Each change is logged on the unit.
 *
 * The files follow the records' files' one way (`#lib/server/files/stored.ts`): stored before the
 * transaction that records them (`addUnitDocument()`), deleted after the one that deletes one
 * (`removeUnitDocument()`), and swept daily (`sweepUnitDocuments()`), which is what deletes a deleted
 * unit's, once it can't come back; under the documents' own prefix in the store (`documentPrefix()`), which
 * the photos' sweep never lists.
 */
import { and, asc, eq } from "drizzle-orm";

import { equipmentSubject } from "#lib/activity/index.ts";
import type { EquipmentDocumentKind } from "#lib/models.ts";
import { changeOrNotFound, visible, visibleOrNone } from "#lib/server/access/index.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { currentTenant, idInTenant } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { equipment, equipmentDocument } from "#lib/server/db/schema.ts";
import { readDocument, serveDocument, sweepDocuments } from "#lib/server/files/documents.ts";
import { documentPrefix } from "#lib/server/files/keys.ts";
import { documentStore } from "#lib/server/files/photos.ts";
import { discardFiles, withStoredFiles } from "#lib/server/files/stored.ts";
import { deleteAndLog, orNotFound } from "#lib/server/records.ts";

import type { UnitDocument } from "../documents/documents.ts";

/** The unit `id` of the tenant, in `runner`, by its id and serial number; a 404 if there's none. */
async function unitOf(runner: Transaction, id: number) {
	const [found] = await runner
		.select({ id: equipment.id, serialNumber: equipment.serialNumber })
		.from(equipment)
		.where(idInTenant(equipment, id));
	return orNotFound(found, m.equipment_not_found());
}

/** What the office says of a document: its title and kind. */
interface DocumentFields {
	title: string;
	kind: EquipmentDocumentKind;
}

/**
 * Adds `file` to the unit `unitId` as a document (`fields`), for whoever may change the unit (the
 * office; a 404 for anyone else, also by a tampered id): checked (`readDocument()`), stored, then
 * recorded and logged as created on the unit, by the signed-in user. Answers the unit's serial
 * number.
 */
export async function addUnitDocument(unitId: number, fields: DocumentFields, file: File) {
	await changeOrNotFound({ type: "equipment", id: unitId });
	const { toStore, filename } = await readDocument(file, fields.title, documentPrefix);
	return withStoredFiles(documentStore(), [toStore], ([stored]) =>
		db.transaction(async (tx) => {
			const unit = await unitOf(tx, unitId);
			const { organizationId, user } = currentTenant();
			const [added] = await tx
				.insert(equipmentDocument)
				.values({
					...fields,
					...stored,
					organizationId,
					equipmentId: unit.id,
					filename,
					userId: user.id,
				})
				.returning({ id: equipmentDocument.id });
			await recordActivity(tx, {
				action: "created",
				subject: { type: "equipment_document", id: added.id, label: fields.title },
				parent: equipmentSubject(unit),
			});
			return unit.serialNumber;
		}),
	);
}

/** The document `id` the viewer may change (the office), in `tx`; a 404 for anyone else's. */
async function documentToChange(tx: Transaction, id: number) {
	const theirs = orNotFound(
		await visible("equipment_document", "change"),
		m.equipment_documents_not_found(),
	);
	const [found] = await tx
		.select({
			id: equipmentDocument.id,
			equipmentId: equipmentDocument.equipmentId,
			title: equipmentDocument.title,
			kind: equipmentDocument.kind,
			objectKey: equipmentDocument.objectKey,
		})
		.from(equipmentDocument)
		.where(and(idInTenant(equipmentDocument, id), theirs));
	return orNotFound(found, m.equipment_documents_not_found());
}

/**
 * Renames the document `id` (its title and kind), for whoever may change it (the office; a 404 for
 * anyone else, also by a tampered id), logged as updated on its unit when something changed.
 */
export async function updateUnitDocument(id: number, fields: DocumentFields) {
	await db.transaction(async (tx) => {
		const found = await documentToChange(tx, id);
		await tx.update(equipmentDocument).set(fields).where(idInTenant(equipmentDocument, found.id));
		await recordActivity(tx, {
			action: "updated",
			subject: { type: "equipment_document", id: found.id, label: fields.title },
			parent: equipmentSubject(await unitOf(tx, found.equipmentId)),
			before: { title: found.title, kind: found.kind },
			after: fields,
		});
	});
}

/**
 * Deletes the document `id`, for whoever may change it (the office; a 404 for anyone else, also by
 * a tampered id), logged as deleted on its unit; then its file, once that has committed.
 */
export async function removeUnitDocument(id: number) {
	const objectKey = await db.transaction(async (tx) => {
		const found = await documentToChange(tx, id);
		await deleteAndLog(equipmentDocument, {
			tx,
			subject: { type: "equipment_document", id: found.id, label: found.title },
			parent: equipmentSubject(await unitOf(tx, found.equipmentId)),
		});
		return found.objectKey;
	});
	await discardFiles(documentStore(), [objectKey]);
}

/** The documents of the unit `unitId` that the viewer may read, by title (the pages group them by kind). */
export async function unitDocuments(unitId: number): Promise<UnitDocument[]> {
	return db
		.select({
			id: equipmentDocument.id,
			title: equipmentDocument.title,
			kind: equipmentDocument.kind,
			contentType: equipmentDocument.contentType,
			size: equipmentDocument.size,
			filename: equipmentDocument.filename,
			createdAt: equipmentDocument.createdAt,
		})
		.from(equipmentDocument)
		.where(
			and(eq(equipmentDocument.equipmentId, unitId), await visibleOrNone("equipment_document")),
		)
		.orderBy(asc(equipmentDocument.title), asc(equipmentDocument.id));
}

export const sweepUnitDocuments = (
	now?: Temporal.Instant,
	store?: ReturnType<typeof documentStore>,
) => sweepDocuments("equipment_document", now, store);
export const serveUnitDocument = (id: string) => serveDocument("equipment_document", id);
