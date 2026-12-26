import type { OrderPriority, OrderStatus } from "#lib/models.ts";

/** @labels partnership */
export const partnerships = [
	"sent",
	"received",
	"active",
	"rejected",
	"withdrawn",
	"ended",
] as const;
export type Partnership = (typeof partnerships)[number];

export const decisions = ["accept", "reject", "withdraw", "end"] as const;
export type Decision = (typeof decisions)[number];
export function choices(state: Partnership): Decision[] {
	switch (state) {
		case "sent":
			return ["withdraw"];
		case "received":
			return ["accept", "reject"];
		case "active":
			return ["end"];
		default:
			return [];
	}
}
export const outcome = {
	accept: "active",
	reject: "rejected",
	withdraw: "withdrawn",
	end: "ended",
} as const;

export interface Brief {
	description: string;
	priority: OrderPriority;
	day: string | null;
}
export type Progress = Exclude<OrderStatus, "invoiced"> | "withdrawn" | "rejected";
export const beforeDispatch = (status: Progress) =>
	status === "awaiting_acceptance" || status === "quote" || status === "scheduled";
export const closed = (status: Progress) =>
	status === "withdrawn" || status === "rejected" || status === "cancelled";
export interface UsedPart {
	name: string;
	/** Empty for a part that isn't in their catalogue. */
	sku: string;
	quantity: number;
	unit: string;
}
export interface Result {
	parts?: UsedPart[];
	photoTypes?: Record<number, string>;
	hours: number;
	photos: number[];
	signoff: {
		signerName: string | null;
		signature: string | null;
		/** Not on results sent before a job could be completed without the customer's signature. */
		unsignedReason?: string | null;
		engineerName: string | null;
		engineerSignature: string | null;
		signedAt: string;
	} | null;
}
