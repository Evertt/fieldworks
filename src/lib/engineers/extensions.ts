/** The engineers' extension points: where modules take part in their pages (see `#lib/extensions/define.ts`). */
import { defineCollector, defineRecordPoints, slotProps } from "#lib/extensions/define.ts";
import type { Transaction } from "#lib/server/db/index.ts";

/**
 * An engineer's points: cards in the columns of their page. The components load their own data
 * through their module's remote functions, and render nothing when they have nothing to say.
 */
export const points = defineRecordPoints("engineers", { detail: slotProps<{ id: number }>() });

/** A day or part-day to flag on a planner's board. Never includes private notes. */
export interface Absence {
	engineerId: number;
	start: Temporal.PlainDate;
	end: Temporal.PlainDate | null;
	label: string;
}
export const absences = defineCollector<
	{ tx?: Transaction; start: Temporal.PlainDate; end: Temporal.PlainDate },
	Absence[]
>("engineers.absences", { onError: "fail" });
