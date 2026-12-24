/**
 * The schemas of the forms that add, edit and delete a record's documents, the same for every kind
 * (`defineDocuments()`): a title and the kind's own `fields`, and for a new one its `parent` (its
 * hidden id) and the file.
 */
import * as v from "valibot";

import { MAX_DOCUMENT_TITLE } from "./documents.ts";
import { hiddenInt, id, text, textMax } from "./schema.ts";

export function documentSchemas<
	const Parent extends v.ObjectEntries,
	const Fields extends v.ObjectEntries,
>(parent: Parent, fields: Fields) {
	const title = v.pipe(text(m.equipment_documents_title_required), textMax(MAX_DOCUMENT_TITLE));
	return {
		add: v.object({
			...parent,
			title,
			...fields,
			file: v.file(m.equipment_documents_file_required),
		}),
		edit: v.object({ version: v.optional(hiddenInt()), id: id(), title, ...fields }),
		remove: v.object({ id: id() }),
	};
}
