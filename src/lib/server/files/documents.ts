import { and } from "drizzle-orm";

import {
	type DocumentType,
	documentTypes,
	MAX_DOCUMENT_BYTES,
	opensInline,
} from "#lib/documents.ts";
import { numberFormatter } from "#lib/i18n/format.ts";
import { currentTenant, idInTenant, inTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { locationDocument, equipmentDocument, orderDocument } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";

import { locationDocumentPrefix, documentPrefix, orderDocumentPrefix } from "./keys.ts";
import { documentStore } from "./photos.ts";
import { serveStoredFile, sweepFiles } from "./stored.ts";
import { sniffType } from "./types.ts";

const megabytes = numberFormatter({ style: "unit", unit: "megabyte", maximumFractionDigits: 0 });

/** A refusal on the form's `file` field. */
const onFile = (message: string) => new Refused({ path: ["file"], message });

const types = Object.keys(documentTypes) as DocumentType[];

/** The longest file name kept, its end (with the extension) if it's longer. */
const MAX_FILENAME = 200;

/**
 * Checks `file` against the limits (a PDF, a JPEG, PNG or WebP image, a Word or Excel file, as its
 * bytes say, of at most `MAX_DOCUMENT_BYTES`), and answers it to store under a new key of the
 * tenant's; a `Refused` on `file` if it isn't one. Before anything is stored.
 */
export async function readDocument(
	file: File,
	title: string,
	prefix: (organizationId: string) => string,
) {
	if (!file.size) throw onFile(m.equipment_documents_file_required());
	if (file.size > MAX_DOCUMENT_BYTES) {
		throw onFile(
			m.equipment_documents_file_too_large({ size: megabytes(MAX_DOCUMENT_BYTES / 2 ** 20) }),
		);
	}
	const bytes = new Uint8Array(await file.arrayBuffer());
	const type = sniffType(bytes, types);
	if (!type) throw onFile(m.equipment_documents_file_unknown());
	const { organizationId } = currentTenant();
	const filename = file.name.trim().slice(-MAX_FILENAME) || `${title}.${documentTypes[type]}`;
	return {
		filename,
		toStore: {
			objectKey: `${prefix(organizationId)}${crypto.randomUUID()}.${documentTypes[type]}`,
			bytes,
			contentType: type,
		},
	};
}

const documents = {
	location_document: { table: locationDocument, prefix: locationDocumentPrefix },
	equipment_document: { table: equipmentDocument, prefix: documentPrefix },
	order_document: { table: orderDocument, prefix: orderDocumentPrefix },
};
type Kind = keyof typeof documents;

export function sweepDocuments(kind: Kind, now = Temporal.Now.instant(), store = documentStore()) {
	const { table, prefix } = documents[kind];
	return sweepFiles(
		{
			store,
			prefix,
			referenced: async (tx, keys) =>
				(
					await tx
						.select({ objectKey: table.objectKey })
						.from(table)
						.where(and(inList(table.objectKey, keys), inTenant(table)))
				).map((row) => row.objectKey),
		},
		now,
	);
}

export async function serveDocument(type: Kind, id: string) {
	const { table } = documents[type];
	const response = await serveStoredFile(
		{ type, id },
		async (documentId) => {
			const [found] = await db
				.select({
					objectKey: table.objectKey,
					contentType: table.contentType,
					filename: table.filename,
				})
				.from(table)
				.where(idInTenant(table, documentId));
			return (
				found && {
					...found,
					disposition: { filename: found.filename, inline: opensInline(found.contentType) },
				}
			);
		},
		documentStore(),
	);
	// Sharing can be withdrawn while the file remains in the store.
	if (type !== "equipment_document") response.headers.set("cache-control", "private, no-store");
	return response;
}
