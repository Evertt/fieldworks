import { m } from "#lib/paraglide/messages.js";

/** Where a step stands: behind the record, where it is now, still to come, or where it ended. */
export type StepState = "done" | "current" | "upcoming" | "ended";

/** What a screen reader hears of where a step stands; an end says so in its title. */
export function stepLabel(state: StepState) {
	switch (state) {
		case "done":
			return m.common_step_done();
		case "current":
			return m.common_step_current();
		case "upcoming":
			return m.common_step_upcoming();
		case "ended":
			return null;
	}
}
