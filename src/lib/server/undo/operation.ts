import type { Final } from "#lib/activity/undo.ts";
import type { Subject } from "#lib/server/activity/index.ts";
import type { Transaction } from "#lib/server/db/index.ts";

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type OperationInput = { id: number } & { [key: string]: Json };
type Versioned = "order" | "equipment" | "customer" | "engineer";

export interface CapturedRow {
	table: string;
	cleared: boolean;
	values: Record<string, Json>;
}

export interface Applied<State> {
	subject: Subject;
	state: State;
	undoable: true | Final;
	rows?: CapturedRow[];
}

export interface Operation<
	Input extends OperationInput = OperationInput,
	State extends Json = Json,
> {
	/** Stored with each step, so it must stay stable. */
	readonly name: string;
	readonly type?: Versioned;
	apply(tx: Transaction, input: Input): Promise<Applied<State> | undefined>;
	undo(
		tx: Transaction,
		step: { subject: Subject; state: State; rows: CapturedRow[] },
	): Promise<void>;
}

export function defineOperation<I extends OperationInput, S extends Json>(
	operation: Operation<I, S>,
) {
	return operation;
}
