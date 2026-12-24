import { and } from "drizzle-orm";
import * as v from "valibot";

import { documentSchemas } from "#lib/document-schemas.ts";
import { id } from "#lib/schema.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import { db } from "#lib/server/db/index.ts";
import { order } from "#lib/server/db/schema.ts";
import { forAnyRole, forMembers } from "#lib/server/remote-functions.ts";

import { orderDocuments } from "../server/documents.ts";
import { orderByNumber } from "../server/lookup.ts";

export const getOrderDocuments = forAnyRole.query(v.string(), async (number) => {
	const seen = await visibleOrNone("order");
	const job = await orderByNumber(number, (where) =>
		db.select({ id: order.id }).from(order).where(and(where, seen)),
	);
	return { orderId: job.id, documents: await orderDocuments.list(job.id) };
});

const schemas = documentSchemas(
	{ orderId: id() },
	{ customerVisible: v.optional(v.boolean(), false) },
);

export const addDocument = forMembers.form(schemas.add, ({ orderId, file, ...said }) =>
	orderDocuments.add(orderId, said, file),
);

export const editDocument = forMembers.form(schemas.edit, ({ id: documentId, ...said }) =>
	orderDocuments.update(documentId, said),
);

export const deleteDocument = forMembers.form(schemas.remove, ({ id: documentId }) =>
	orderDocuments.remove(documentId),
);
