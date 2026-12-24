import { and, asc, eq } from "drizzle-orm";

import { orderSubject } from "#lib/activity/index.ts";
import { changeOrNotFound, visible, visibleOrNone } from "#lib/server/access/index.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { currentTenant, idInTenant } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { order, orderDocument } from "#lib/server/db/schema.ts";
import { readDocument, serveDocument, sweepDocuments } from "#lib/server/files/documents.ts";
import { orderDocumentPrefix } from "#lib/server/files/keys.ts";
import { documentStore } from "#lib/server/files/photos.ts";
import { discardFiles, withStoredFiles } from "#lib/server/files/stored.ts";
import { deleteAndLog, orNotFound } from "#lib/server/records.ts";

async function orderOf(runner: Transaction, id: number) {
	const [found] = await runner
		.select({ id: order.id, number: order.number })
		.from(order)
		.where(idInTenant(order, id));
	return orNotFound(found, m.orders_not_found_plain());
}

interface DocumentFields {
	title: string;
	customerVisible: boolean;
}

export async function addOrderDocument(orderId: number, fields: DocumentFields, file: File) {
	await changeOrNotFound({ type: "order", id: orderId });
	const { toStore, filename } = await readDocument(file, fields.title, orderDocumentPrefix);
	return withStoredFiles(documentStore(), [toStore], ([stored]) =>
		db.transaction(async (tx) => {
			const job = await orderOf(tx, orderId);
			const { organizationId, user } = currentTenant();
			const [added] = await tx
				.insert(orderDocument)
				.values({
					...fields,
					...stored,
					organizationId,
					orderId: job.id,
					filename,
					userId: user.id,
				})
				.returning({ id: orderDocument.id });
			await recordActivity(tx, {
				action: "created",
				subject: { type: "order_document", id: added.id, label: fields.title },
				parent: orderSubject(job),
				after: fields,
			});
		}),
	);
}

async function documentToChange(tx: Transaction, id: number) {
	const theirs = orNotFound(
		await visible("order_document", "change"),
		m.equipment_documents_not_found(),
	);
	const [found] = await tx
		.select({
			id: orderDocument.id,
			orderId: orderDocument.orderId,
			title: orderDocument.title,
			customerVisible: orderDocument.customerVisible,
			objectKey: orderDocument.objectKey,
		})
		.from(orderDocument)
		.where(and(idInTenant(orderDocument, id), theirs));
	return orNotFound(found, m.equipment_documents_not_found());
}

export async function updateOrderDocument(id: number, fields: DocumentFields) {
	await db.transaction(async (tx) => {
		const found = await documentToChange(tx, id);
		await tx.update(orderDocument).set(fields).where(idInTenant(orderDocument, found.id));
		await recordActivity(tx, {
			action: "updated",
			subject: { type: "order_document", id: found.id, label: fields.title },
			parent: orderSubject(await orderOf(tx, found.orderId)),
			before: { title: found.title, customerVisible: found.customerVisible },
			after: fields,
		});
	});
}

export async function removeOrderDocument(id: number) {
	const objectKey = await db.transaction(async (tx) => {
		const found = await documentToChange(tx, id);
		await deleteAndLog(orderDocument, {
			tx,
			subject: { type: "order_document", id: found.id, label: found.title },
			parent: orderSubject(await orderOf(tx, found.orderId)),
		});
		return found.objectKey;
	});
	await discardFiles(documentStore(), [objectKey]);
}

export async function orderDocuments(orderId: number) {
	return db
		.select({
			id: orderDocument.id,
			title: orderDocument.title,
			customerVisible: orderDocument.customerVisible,
			contentType: orderDocument.contentType,
			size: orderDocument.size,
			filename: orderDocument.filename,
			createdAt: orderDocument.createdAt,
		})
		.from(orderDocument)
		.where(and(eq(orderDocument.orderId, orderId), await visibleOrNone("order_document")))
		.orderBy(asc(orderDocument.title), asc(orderDocument.id));
}

export const sweepOrderDocuments = () => sweepDocuments("order_document");
export const serveOrderDocument = (id: string) => serveDocument("order_document", id);
