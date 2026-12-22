/** How long a change can be undone, in seconds. */
export const UNDO_SECONDS = 30;
/** Extra time for an undo request on its way. */
export const UNDO_GRACE_SECONDS = 5;
export const KEPT_FOR = { minutes: 10 };

export type Final = "customer_told" | "more_changed";
export interface UndoOffer {
	token: string;
	records: number;
	expiresAt: string;
}

/** A delete form's answer; the dialog goes to `location` itself, since a redirect carries no token. */
export interface UndoableDeletion {
	location: string;
	undo: UndoOffer;
}
