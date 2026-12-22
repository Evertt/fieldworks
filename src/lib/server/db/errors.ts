import { isOneOf } from "../../one-of.ts";
import { type Problem, Refused } from "../refused.ts";

/**
 * Whether a database error (or its cause, when wrapped by drizzle) has one of `codes` (libsql's), or
 * its `message`: a Durable Object gives no code.
 */
function violates(error: unknown, message: RegExp, ...codes: string[]): boolean {
	for (let cause = error; cause instanceof Error; cause = cause.cause) {
		const { code } = cause as { code?: unknown };
		if (isOneOf(codes, code) || message.test(cause.message)) return true;
	}
	return false;
}

/** Whether a database error is a failed foreign key. */
export const isForeignKeyViolation = (error: unknown) =>
	violates(error, /FOREIGN KEY constraint failed/, "SQLITE_CONSTRAINT_FOREIGNKEY");

/** SQLite reports an occupied primary key separately from another unique index on libsql. */
export const isUniqueViolation = (error: unknown) =>
	violates(
		error,
		/UNIQUE constraint failed/,
		"SQLITE_CONSTRAINT_UNIQUE",
		"SQLITE_CONSTRAINT_PRIMARYKEY",
	);

/** Whether a row has values that its table's CHECK refuses. */
export const isCheckViolation = (error: unknown) =>
	violates(error, /CHECK constraint failed/, "SQLITE_CONSTRAINT_CHECK");

/** Whether it's any of these: the row is refused for what it holds. */
export const isConstraintViolation = (error: unknown) =>
	isForeignKeyViolation(error) || isUniqueViolation(error) || isCheckViolation(error);

/**
 * Runs a write; if it breaks a reference (the database refuses it with a foreign key error),
 * refuses (`Refused`) with `problems` instead of failing. E.g. deleting a record that other rows
 * still refer to. Sections check the references they know about first, with a specific message;
 * this catches the rest, e.g. rows of optional modules that the core sections don't know about.
 */
export async function refuseIfReferenced<T>(
	run: () => Promise<T>,
	...problems: (Problem | string)[]
): Promise<T> {
	try {
		return await run();
	} catch (error) {
		if (isForeignKeyViolation(error)) throw new Refused(...problems);
		throw error;
	}
}
