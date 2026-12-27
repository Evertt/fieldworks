import type { WorkOrderPart } from "./extensions.ts";

/** Already worded by the server, including module-specific labels. Render verbatim.
 * Follow-up and delivery are separate from what was approved. */
export interface VisitDocument {
	format: 1;
	language: string;
	number: string;
	organization: string;
	customer: string;
	title: string;
	sections: WorkOrderPart[];
	amendment?: WorkOrderPart;
	scope: string;
	photos: number[];
	signatures: string;
	engineer: string;
	client: string;
}

export interface VisitCopy {
	document: VisitDocument;
	accepted: string;
	engineerName: string | null;
	engineerSignature: string | null;
	signerName: string | null;
	signature: string | null;
	unsignedReason: string | null;
}
