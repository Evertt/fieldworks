/** The engineers' extension points: where modules take part in their pages (see `#lib/extensions/define.ts`). */
import { defineCollector, defineRecordPoints, slotProps } from "#lib/extensions/define.ts";
import type { Transaction } from "#lib/server/db/index.ts";

/**
 * An engineer's points: cards in the columns of their page. The components load their own data
 * through their module's remote functions, and render nothing when they have nothing to say.
 */
export const points = defineRecordPoints("engineers", { detail: slotProps<{ id: number }>() });

/**
 * A day or part-day to flag on a planner's board. Never includes private notes, and why someone is
 * away only for a viewer who may read it.
 */
export interface Absence {
	engineerId: number;
	start: Temporal.PlainDate;
	end: Temporal.PlainDate | null;
	/** Why, in a word or two; `null` when the viewer may only know that they are away. */
	label: string | null;
}
export const absences = defineCollector<
	{ tx?: Transaction; start: Temporal.PlainDate; end: Temporal.PlainDate },
	Absence[]
>("engineers.absences", { onError: "fail" });

export interface Reservation {
	engineerId: number;
	start: Temporal.Instant;
	end: Temporal.Instant;
	source: string;
}
export interface ReservationQuery {
	tx?: Transaction;
	engineerIds: readonly number[];
	from: Temporal.Instant;
	until: Temporal.Instant;
}
export const reservations = defineCollector<ReservationQuery, Reservation[]>(
	"engineers.reservations",
	{ onError: "fail" },
);
