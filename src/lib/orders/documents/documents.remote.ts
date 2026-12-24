import { and } from "drizzle-orm";
import * as v from "valibot";

import { MAX_DOCUMENT_TITLE } from "#lib/documents.ts";
import { id, text, textMax } from "#lib/schema.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import { db } from "#lib/server/db/index.ts";
import { order } from "#lib/server/db/schema.ts";
import { forAnyRole, forMembers } from "#lib/server/remote-functions.ts";

import {
	addOrderDocument,
	removeOrderDocument,
	orderDocuments,
	updateOrderDocument,
} from "../server/documents.ts";
import { orderByNumber } from "../server/lookup.ts";

export const getOrderDocuments = forAnyRole.query(v.string(), async (number) => {
	const seen = await visibleOrNone("order");
	const job = await orderByNumber(number, (where) =>
		db.select({ id: order.id }).from(order).where(and(where, seen)),
	);
	return { orderId: job.id, documents: await orderDocuments(job.id) };
});

const fields = {
	title: v.pipe(text(m.equipment_documents_title_required), textMax(MAX_DOCUMENT_TITLE)),
	customerVisible: v.optional(v.boolean(), false),
};

export const addDocument = forMembers.form(
	v.object({ orderId: id(), ...fields, file: v.file(m.equipment_documents_file_required) }),
	async ({ orderId, file, ...document }) => {
		await addOrderDocument(orderId, document, file);
	},
);

export const editDocument = forMembers.form(v.object({ id: id(), ...fields }), async (input) => {
	const { id: documentId, ...document } = input;
	await updateOrderDocument(documentId, document);
});

export const deleteDocument = forMembers.form(
	v.object({ id: id() }),
	async ({ id: documentId }) => {
		await removeOrderDocument(documentId);
	},
);
