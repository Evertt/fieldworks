/**
 * The records' documents (a unit's manuals, a location's plans, an order's attachments): what the
 * server takes for one (`readDocument()`), and `defineDocuments()`, the one way to keep them.
 */
import { and, asc, eq } from "drizzle-orm";
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";

import type { LoggedType } from "#lib/activity/index.ts";
import {
	type DocumentInfo,
	type DocumentType,
	documentTypes,
	MAX_DOCUMENT_BYTES,
	opensInline,
} from "#lib/documents.ts";
import { numberFormatter } from "#lib/i18n/format.ts";
import { changeOrNotFound, visible, visibleOrNone } from "#lib/server/access/index.ts";
import { recordActivity, type Subject } from "#lib/server/activity/index.ts";
import { editVersion } from "#lib/server/activity/version.ts";
import { currentTenant, idInTenant, inTenant, type TenantTable } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { deleteAndLog, orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";
import { saveAndLog } from "#lib/server/save.ts";

import { documentStore } from "./photos.ts";
import {
	discardFiles,
	serveStoredFile,
	type StoredFile,
	sweepFiles,
	withStoredFiles,
} from "./stored.ts";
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
async function readDocument(file: File, title: string, prefix: (organizationId: string) => string) {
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

/** The columns that every kind of document's table has. */
type CommonColumn =
	| "title"
	| "objectKey"
	| "contentType"
	| "size"
	| "filename"
	| "userId"
	| "createdAt";

type DocumentTable = SQLiteTable & TenantTable & Record<CommonColumn, SQLiteColumn>;

/** The columns of a kind's own: its parent's id and what it says besides its title. */
type OwnColumn<Row> = Exclude<keyof Row & string, CommonColumn | "id" | "organizationId">;

/** Those that can be the parent's id: a number that's always there. */
type ParentColumn<Row> = {
	[Name in OwnColumn<Row>]: Row[Name] extends number ? Name : never;
}[OwnColumn<Row>];

/** A kind of document: whose it is, and what it says besides its title. */
interface DocumentKind<T extends DocumentTable, Parent, Field> {
	/** Its type in the activity log and the access registry, which has it as a part of its parent's. */
	type: Exclude<LoggedType, "order" | "order_type" | "company">;
	table: T;
	/** The kind's own folder in the store (`./keys.ts`), which its sweep goes through. */
	prefix: (organizationId: string) => string;
	parent: {
		type: LoggedType;
		/** The parent's id in `table`. */
		key: Parent;
		/** The tenant's parent `id` as the log knows it, or a 404. */
		find: (tx: Transaction, id: number) => Promise<Subject>;
	};
	/** What the office says of it besides its title. */
	fields: readonly Field[];
	/** A browser may keep the file for a day. Not where the office can stop sharing it. */
	cached?: boolean;
}

/**
 * The documents of one kind of record, e.g. a unit's: the one way to add, change, remove, list,
 * serve and sweep them. The access registry decides who reads and changes which (a 404 for anyone
 * else, also by a tampered id), and each change is logged on the document's parent. The files go
 * the records' files' one way (`./stored.ts`).
 *
 * ```ts
 * export const unitDocuments = defineDocuments({
 * 	type: "equipment_document",
 * 	table: equipmentDocument,
 * 	prefix: documentPrefix,
 * 	parent: { type: "equipment", key: "equipmentId", find: async (tx, id) => … },
 * 	fields: ["kind"],
 * });
 * ```
 *
 * A kind is complete with its rule in the registry, a route in `src/routes/documents/` that
 * `serve`s it, its folder in `src/mobile/files.json`, its `sweep` in the daily run, and a
 * `<DocumentsCard>`; `src/tests/unit/documents.spec.ts` checks these.
 */
export function defineDocuments<
	T extends DocumentTable,
	Parent extends ParentColumn<T["$inferSelect"]>,
	Field extends Exclude<OwnColumn<T["$inferSelect"]>, Parent>,
>({ type, table, prefix, parent, fields, cached = false }: DocumentKind<T, Parent, Field>) {
	type Row = T["$inferSelect"];
	type Fields = { title: string } & Pick<Row, Field>;
	const columns = table as unknown as Record<Parent | Field, SQLiteColumn>;

	/** The document `id` the viewer may change, with its parent, in `tx`; a 404 for anyone else's. */
	async function toChange(tx: Transaction, id: number) {
		const theirs = orNotFound(await visible(type, "change"), m.equipment_documents_not_found());
		const rows = await tx
			.select()
			.from(table as DocumentTable)
			.where(and(idInTenant(table, id), theirs));
		const found = orNotFound(rows, m.equipment_documents_not_found()) as Row & {
			id: number;
			title: string;
			objectKey: string;
		};
		return { found, parent: await parent.find(tx, found[parent.key] as number) };
	}

	return {
		/**
		 * Adds `file` to the parent `parentId`, for whoever may change that: checked
		 * (`readDocument()`), stored, then recorded by the signed-in user.
		 */
		async add(parentId: number, said: Fields, file: File) {
			await changeOrNotFound({ type: parent.type, id: parentId });
			const { toStore, filename } = await readDocument(file, said.title, prefix);
			await withStoredFiles(documentStore(), [toStore], ([stored]) =>
				db.transaction(async (tx) => {
					const owner = await parent.find(tx, parentId);
					const { organizationId, user } = currentTenant();
					const [added] = await tx
						.insert(table as DocumentTable)
						.values({
							...said,
							...stored,
							organizationId,
							[parent.key]: parentId,
							filename,
							userId: user.id,
						} as DocumentTable["$inferInsert"])
						.returning({ id: table.id });
					await recordActivity(tx, {
						action: "created",
						subject: { type, id: added.id as number, label: said.title },
						parent: owner,
					});
				}),
			);
		},

		/** Changes what the document `id` says, logged when something changed. */
		async update(id: number, { version, ...said }: Fields & { version?: number }) {
			await db.transaction(async (tx) => {
				const { found, parent: owner } = await toChange(tx, id);
				await saveAndLog(tx, table as DocumentTable, {
					before: found,
					values: said,
					type,
					label: said.title,
					parent: owner,
					version,
				});
			});
		},

		/** Deletes the document `id`; then its file, once that has committed. */
		async remove(id: number) {
			const objectKey = await db.transaction(async (tx) => {
				const { found, parent: owner } = await toChange(tx, id);
				await deleteAndLog(table, {
					tx,
					subject: { type, id, label: found.title },
					parent: owner,
				});
				return found.objectKey;
			});
			await discardFiles(documentStore(), [objectKey]);
		},

		/** The documents of the parent `parentId` that the viewer may read, by title. */
		async list(parentId: number) {
			const rows = await db
				.select({
					id: table.id,
					version: editVersion(type, table.id),
					title: table.title,
					contentType: table.contentType,
					size: table.size,
					filename: table.filename,
					createdAt: table.createdAt,
					...Object.fromEntries(fields.map((field) => [field, columns[field]])),
				})
				.from(table as DocumentTable)
				.where(and(eq(columns[parent.key], parentId), await visibleOrNone(type)))
				.orderBy(asc(table.title), asc(table.id));
			return rows as (DocumentInfo & Pick<Row, Field>)[];
		},

		/** The file of the document `id` (from the URL), for whoever may read it. */
		async serve(id: string) {
			const response = await serveStoredFile(
				{ type, id },
				async (documentId) => {
					const [found] = (await db
						.select({
							objectKey: table.objectKey,
							contentType: table.contentType,
							filename: table.filename,
						})
						.from(table as DocumentTable)
						.where(idInTenant(table, documentId))) as Pick<
						StoredFile & DocumentInfo,
						"objectKey" | "contentType" | "filename"
					>[];
					return (
						found && {
							...found,
							disposition: { filename: found.filename, inline: opensInline(found.contentType) },
						}
					);
				},
				documentStore(),
			);
			if (!cached) response.headers.set("cache-control", "private, no-store");
			return response;
		},

		/** Deletes the tenant's day-old files of this kind that no row points to (the daily run). */
		sweep: (now = Temporal.Now.instant(), store = documentStore()) =>
			sweepFiles(
				{
					store,
					prefix,
					referenced: async (tx, keys) =>
						(
							await tx
								.select({ objectKey: table.objectKey })
								.from(table as DocumentTable)
								.where(and(inList(table.objectKey, keys), inTenant(table)))
						).map((row) => row.objectKey as string),
				},
				now,
			),
	};
}
