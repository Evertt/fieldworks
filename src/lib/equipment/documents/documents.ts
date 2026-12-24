import type { DocumentInfo } from "#lib/documents.ts";
import type { EquipmentDocumentKind } from "#lib/models.ts";

export interface UnitDocument extends DocumentInfo {
	kind: EquipmentDocumentKind;
}
