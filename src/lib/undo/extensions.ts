/**
 * Undo's extension points (see `#lib/extensions/define.ts`): the modules have a say when a deleted
 * record comes back. `putBack()` (`#lib/server/undo/restore.ts`) asks them, for the user's Undo and
 * for a restore from "Recently deleted" alike.
 */
import type { LoggedType } from "#lib/activity/index.ts";
import { defineVote } from "#lib/extensions/define.ts";
// Only the type: this file is isomorphic.
import type { Transaction } from "#lib/server/db/index.ts";

/** A deleted record that is back, in `tx`, which a refusal rolls back. */
export interface Restoring {
	/** The transaction its rows were put back in: a module reads them, and what's there now, in it. */
	tx: Transaction;
	type: LoggedType;
	id: number;
}

/**
 * Whether a deleted record may come back (`Restoring`): a module refuses one that breaks a rule of
 * its own that the database doesn't hold, with what its form says of it (a contract's unit covered
 * by another contract meanwhile, a material's name taken).
 */
export const restoring = defineVote<Restoring>("undo.restoring");
