/**
 * The undo playground's order, for `<UndoPlayground>`: you and a colleague give it a status, each
 * change logged as the activity log does. It goes by the server's rules, in the app's own words:
 *
 * - a status you give an order that a customer reported is final (`orderStatus`,
 *   `src/lib/orders/server/operations.ts`);
 * - an undo needs your change to be the order's newest, leaving out what was undone and the undos
 *   (`newestEntry()`, `src/lib/server/activity/version.ts`, and `undoToken()`,
 *   `src/lib/server/undo/undo.ts`). It puts the status back, marks your change undone and logs the
 *   undo after it; there's no redo.
 */
import type { Final } from "#lib/activity/undo.ts";
import { type ManualOrderStatus, manualOrderStatuses } from "#lib/models.ts";
import { m } from "#lib/paraglide/messages.js";

/** Who made a change: you, or your colleague. */
export type Who = "you" | "colleague";

/** The colleague who changes the order too. */
export const colleague = "Anouk de Vries";

/** The playground's order. */
export const playgroundOrder = "ORD-2026-00042";

/** An entry of the order's history. */
export interface PlayEntry {
	id: number;
	who: Who;
	/** A change of its status, or the undo of one. */
	action: "updated" | "undone";
	from: ManualOrderStatus;
	to: ManualOrderStatus;
	/** The change was undone. */
	undone: boolean;
}

export interface Playground {
	status: ManualOrderStatus;
	/** Whether the customer reported it, who is then told of its changes. */
	reported: boolean;
	/** Oldest first. */
	entries: readonly PlayEntry[];
}

export const startPlayground = (reported = false): Playground => ({
	status: "quote",
	reported,
	entries: [],
});

/** The statuses the order can be given now: those it hasn't. */
export const choices = (state: Playground) =>
	manualOrderStatuses.filter((status) => status !== state.status);

/** `who` gives the order the status `to`: the order after it, the entry, and why it's final, if so. */
export function giveStatus(
	state: Playground,
	who: Who,
	to: ManualOrderStatus,
): { state: Playground; entry: PlayEntry; final?: Final } {
	const entry: PlayEntry = {
		id: state.entries.length + 1,
		who,
		action: "updated",
		from: state.status,
		to,
		undone: false,
	};
	return {
		state: { ...state, status: to, entries: [...state.entries, entry] },
		entry,
		...(state.reported && { final: "customer_told" }),
	};
}

/** Your undo of your change `id`: the order with its status back, or why it's refused. */
export function undoChange(
	state: Playground,
	id: number,
): { state: Playground } | { refused: string } {
	const newest = state.entries.findLast((each) => each.action !== "undone" && !each.undone);
	if (newest?.id !== id) {
		return {
			refused:
				newest?.who === "colleague"
					? m.common_undo_changed_by({ name: colleague })
					: m.common_undo_changed_by_you(),
		};
	}
	const undo: PlayEntry = {
		id: state.entries.length + 1,
		who: "you",
		action: "undone",
		from: newest.to,
		to: newest.from,
		undone: false,
	};
	return {
		state: {
			...state,
			status: newest.from,
			entries: [
				...state.entries.map((each) => (each === newest ? { ...each, undone: true } : each)),
				undo,
			],
		},
	};
}
