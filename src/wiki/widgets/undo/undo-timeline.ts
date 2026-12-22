/**
 * When an Undo still works, for `<UndoTimeline>`: the window's moments, read from the app's own
 * constants (`#lib/activity/undo.ts`), so the drawing follows them. The toast offers Undo for
 * `UNDO_SECONDS`; the server accepts one for `UNDO_GRACE_SECONDS` more, for a request sent at the
 * last moment; the copy of a deleted record is kept for `KEPT_FOR`, past the line's end.
 */
import { KEPT_FOR, UNDO_GRACE_SECONDS, UNDO_SECONDS } from "#lib/activity/undo.ts";
import { formatNumber } from "#lib/i18n/format.ts";
import { m } from "#lib/paraglide/messages.js";

/** What was done: a change of a record, or its deletion. */
export type UndoKind = "change" | "delete";

/** Where a moment falls: while the toast offers Undo, in the server's grace, or after. */
export type UndoMoment = "toast" | "grace" | "late";

/** From when the server refuses an undo, in seconds. */
export const serverStops = UNDO_SECONDS + UNDO_GRACE_SECONDS;

/** How far the timeline reaches, in seconds. */
export const timelineEnd = serverStops + 10;

/** The timeline's marks, in seconds, with what happens then. */
export const timelineMarks = [
	{ at: 0, label: m.wiki_undo_mark_done },
	{ at: UNDO_SECONDS, label: m.wiki_undo_mark_toast_gone },
	{ at: serverStops, label: m.wiki_undo_mark_server_stops },
] as const;

/** For how many minutes a deleted record's copy is kept, as text. */
export const keptMinutes = () => formatNumber(KEPT_FOR.minutes);

/** Where `seconds` after the change falls. */
export function momentAt(seconds: number): UndoMoment {
	if (seconds < UNDO_SECONDS) return "toast";
	if (seconds < serverStops) return "grace";
	return "late";
}

/** What an Undo arriving `seconds` after a change of `kind` does. */
export function undoOutcome(kind: UndoKind, seconds: number): { undone: boolean; text: string } {
	const moment = momentAt(seconds);
	if (moment === "grace") return { undone: true, text: m.wiki_undo_outcome_grace() };
	if (moment === "toast") {
		return {
			undone: true,
			text: kind === "delete" ? m.wiki_undo_outcome_restored() : m.wiki_undo_outcome_put_back(),
		};
	}
	const reason = m.common_undo_unavailable();
	return {
		undone: false,
		text:
			kind === "delete"
				? m.wiki_undo_outcome_gone({ reason, minutes: keptMinutes() })
				: m.wiki_undo_outcome_too_late({ reason }),
	};
}
