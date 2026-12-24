/** What `<Sequence>` draws: who takes part, and the steps between them, from top to bottom. */
import type { TermId } from "../terms.ts";

export interface Lane {
	/** Its name: a message function, read where it's shown. */
	name: () => string;
	/** What explains it when its name is clicked. */
	term?: TermId;
	/** The one the diagram is about, in the theme's colour. */
	accent?: boolean;
}

export interface Step {
	/** The lanes it goes from and to, by index; the same one for what a lane does by itself. */
	from: number;
	to: number;
	/** What happens: a message function, whose text may hold terms (`[[gate|the gate]]`). */
	text: () => string;
	/** What follows by itself (news, an answer), drawn dashed. */
	dashed?: boolean;
}

/**
 * The grid columns a step covers, with two columns to a lane so that its line runs from the middle
 * of one lane to the middle of the other; a step of one lane covers the lane.
 */
export function stepColumns({ from, to }: Pick<Step, "from" | "to">) {
	const [first, last] = [Math.min(from, to), Math.max(from, to)];
	return first === last
		? { start: first * 2 + 1, end: first * 2 + 3 }
		: { start: first * 2 + 2, end: last * 2 + 2 };
}
