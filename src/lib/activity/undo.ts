/** How long a change can be undone, in seconds. */
export const UNDO_SECONDS = 30;
/** Extra time for an undo request on its way. */
export const UNDO_GRACE_SECONDS = 5;
/** How long a deleted record can be restored: 30 days, in hours since an `Instant` adds no days. */
export const KEPT_FOR = { hours: 30 * 24 };

export type Final = "customer_told" | "more_changed";
export interface UndoOffer {
	token: string;
	records: number;
	/**
	 * How long it runs (ms), counted from when the request that answers it reached the server. The
	 * browser counts it from when it sent that request, so it needs no clock that agrees with the
	 * server's, and a slow connection ends the offer early rather than late.
	 */
	runsFor: number;
}

/** A delete form's answer; the dialog goes to `location` itself, since a redirect carries no token. */
export interface UndoableDeletion {
	location: string;
	undo?: UndoOffer;
}
