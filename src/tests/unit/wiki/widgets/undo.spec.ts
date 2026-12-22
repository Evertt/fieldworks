import { describe, expect, test } from "vite-plus/test";

import { UNDO_GRACE_SECONDS, UNDO_SECONDS } from "#lib/activity/undo.ts";
import {
	choices,
	colleague,
	giveStatus,
	startPlayground,
	undoChange,
} from "#wiki/widgets/undo/undo-playground.ts";
import { momentAt, timelineMarks, undoOutcome } from "#wiki/widgets/undo/undo-timeline.ts";

/** `undoChange()` where it should go through: the order after it. */
function undone(...change: Parameters<typeof undoChange>) {
	const answer = undoChange(...change);
	if ("refused" in answer) throw new Error(answer.refused);
	return answer.state;
}

describe("the undo playground", () => {
	test("your change is undone: the status back, the change marked, the undo logged after it", () => {
		const { state, entry } = giveStatus(startPlayground(), "you", "scheduled");
		expect(state.status).toBe("scheduled");
		const after = undone(state, entry.id);
		expect(after.status).toBe("quote");
		expect(after.entries).toMatchObject([
			{ who: "you", action: "updated", from: "quote", to: "scheduled", undone: true },
			{ who: "you", action: "undone", from: "scheduled", to: "quote", undone: false },
		]);
	});

	test("is refused once your colleague changed it since, naming them", () => {
		const mine = giveStatus(startPlayground(), "you", "scheduled");
		const theirs = giveStatus(mine.state, "colleague", "in_progress");
		expect(undoChange(theirs.state, mine.entry.id)).toEqual({
			refused: `Changed by ${colleague} since`,
		});
	});

	test("also when your colleague gave it the same status again", () => {
		const mine = giveStatus(startPlayground(), "you", "scheduled");
		const away = giveStatus(mine.state, "colleague", "in_progress");
		const back = giveStatus(away.state, "colleague", "scheduled");
		expect(undoChange(back.state, mine.entry.id)).toHaveProperty("refused");
	});

	test("your own newer change refuses the older one's undo, until that is undone too", () => {
		const first = giveStatus(startPlayground(), "you", "scheduled");
		const second = giveStatus(first.state, "you", "completed");
		expect(undoChange(second.state, first.entry.id)).toEqual({ refused: "You changed it since" });
		const back = undone(second.state, second.entry.id);
		expect(undone(back, first.entry.id).status).toBe("quote");
	});

	test("a status given to an order the customer reported is final", () => {
		expect(giveStatus(startPlayground(), "you", "scheduled").final).toBeUndefined();
		expect(giveStatus(startPlayground(true), "you", "scheduled").final).toBe("customer_told");
	});

	test("offers the statuses the order hasn't", () => {
		expect(choices(startPlayground())).not.toContain("quote");
		expect(choices(startPlayground())).toContain("scheduled");
	});
});

describe("the undo timeline", () => {
	const stops = UNDO_SECONDS + UNDO_GRACE_SECONDS;

	test("its marks are the app's window and grace", () => {
		expect(timelineMarks.map((mark) => mark.at)).toEqual([0, UNDO_SECONDS, stops]);
	});

	test("an undo in the window or the grace puts back; after it, the change stays", () => {
		expect(momentAt(UNDO_SECONDS - 1)).toBe("toast");
		expect(momentAt(UNDO_SECONDS)).toBe("grace");
		expect(momentAt(stops)).toBe("late");
		expect(undoOutcome("change", 10).undone).toBe(true);
		expect(undoOutcome("delete", stops - 1).undone).toBe(true);
		for (const kind of ["change", "delete"] as const) {
			expect(undoOutcome(kind, stops)).toMatchObject({
				undone: false,
				text: expect.stringContaining("This change can't be undone"),
			});
		}
	});
});
