import { and, desc, eq, gt, isNull, lte, max, or, sql } from "drizzle-orm";

import {
	type Final,
	KEPT_FOR,
	UNDO_SECONDS,
	UNDO_GRACE_SECONDS,
	type UndoOffer,
} from "#lib/activity/undo.ts";
import type { RecordRef } from "#lib/server/access/index.ts";
import { currentTenant, inTenant, isSystemUser } from "#lib/server/auth/index.ts";
import { db, type Runner, type Transaction } from "#lib/server/db/index.ts";
import { insertRows } from "#lib/server/db/parameters.ts";
import { activity, deletion, deletionRow, undoStep } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";

import type { Json, Operation, OperationInput } from "./operation.ts";
import { deleteOldDeletions } from "./rows.ts";

export interface Ran {
	changed: boolean;
	undo?: UndoOffer;
	final?: Final;
}
export interface Batch {
	readonly token: string;
	/** When its command began, which its offer's `runsFor` counts from. */
	readonly startedAt: Temporal.Instant;
}
export interface RunOptions {
	batch?: Batch;
	required?: boolean;
}

export const newBatch = (): Batch => ({
	token: crypto.randomUUID(),
	startedAt: Temporal.Now.instant(),
});
export const ownSteps = (token?: string) =>
	and(
		inTenant(undoStep),
		eq(undoStep.userId, currentTenant().user.id),
		token === undefined ? undefined : eq(undoStep.token, token),
	);

const expiry = () =>
	Temporal.Now.instant()
		.add({ seconds: UNDO_SECONDS })
		.round({ smallestUnit: "millisecond", roundingMode: "floor" });

/** How long an offer that ends at `expiresAt` runs from `startedAt`, its request's start. */
const runsFor = (startedAt: Temporal.Instant, expiresAt: Temporal.Instant) =>
	expiresAt.epochMilliseconds - startedAt.epochMilliseconds;

export async function offerOf({ token, startedAt }: Batch): Promise<UndoOffer | undefined> {
	const expiresAt = expiry();
	const steps = await db
		.update(undoStep)
		.set({ expiresAt })
		.where(and(ownSteps(token), isNull(undoStep.expiresAt)))
		.returning({ id: undoStep.id });
	if (steps.length) return { token, records: steps.length, runsFor: runsFor(startedAt, expiresAt) };
}

export async function openOffers() {
	const startedAt = Temporal.Now.instant();
	const steps = await db
		.select({ token: undoStep.token, label: undoStep.subjectLabel, expiresAt: undoStep.expiresAt })
		.from(undoStep)
		.where(and(ownSteps(), gt(undoStep.expiresAt, startedAt)))
		.orderBy(desc(undoStep.expiresAt), desc(undoStep.id));
	return [...Map.groupBy(steps, (s) => s.token)].map(([token, group]) => ({
		token,
		records: group.length,
		runsFor: runsFor(startedAt, group[0].expiresAt!),
		...(group.length === 1 ? { label: group[0].label } : {}),
	}));
}

export async function deleteOldSteps(tx: Runner = db) {
	const now = Temporal.Now.instant();
	await tx
		.delete(undoStep)
		.where(
			and(
				inTenant(undoStep),
				or(
					lte(undoStep.expiresAt, now.subtract({ seconds: 60 + UNDO_GRACE_SECONDS })),
					and(isNull(undoStep.expiresAt), lte(undoStep.createdAt, now.subtract({ minutes: 10 }))),
				),
			),
		);
}

export function runOperation<I extends OperationInput, S extends Json>(
	operation: Operation<I, S>,
	input: I,
	options?: RunOptions,
): Promise<Ran> {
	return db.transaction((tx) => runIn(tx, operation, input, options));
}

export async function runIn<I extends OperationInput, S extends Json>(
	tx: Transaction,
	operation: Operation<I, S>,
	input: I,
	{ batch, required }: RunOptions = {},
): Promise<Ran> {
	const { token, startedAt } = batch ?? newBatch();
	await deleteOldSteps(tx);
	await deleteOldDeletions(tx, Temporal.Now.instant());
	const { organizationId, user, modules } = currentTenant();
	const [{ last }] = await tx
		.select({ last: max(activity.id) })
		.from(activity)
		.where(inTenant(activity));
	const applied = await operation.apply(tx, input);
	if (!applied) {
		if (required) throw new Refused(m.common_undo_unavailable());
		return { changed: false };
	}
	// SQLite has one writer. Every entry after this transaction's watermark came from apply.
	const entries = await tx
		.select({ id: activity.id, type: activity.subjectType, subjectId: activity.subjectId })
		.from(activity)
		.where(and(inTenant(activity), gt(activity.id, last ?? 0)));
	const { subject, state, rows, undoable } = applied;
	const target: RecordRef = { type: operation.type ?? subject.type, id: input.id };
	const entry = entries.find((e) => e.type === subject.type && e.subjectId === String(subject.id));
	const matches = entry && subject.type === target.type && String(subject.id) === String(target.id);
	const final =
		!matches || entries.length !== 1 ? "more_changed" : undoable === true ? undefined : undoable;
	if (final && required) throw new Refused(m.common_undo_unavailable());
	const createdAt = Temporal.Now.instant();
	const record = {
		organizationId,
		subjectType: subject.type,
		subjectId: Number(subject.id),
		subjectLabel: subject.label,
		entryId: entry?.id ?? 0,
		createdAt,
	};
	let deletionId;
	if (rows) {
		const [kept] = await tx
			.insert(deletion)
			.values({ ...record, operation: operation.name, keptUntil: createdAt.add(KEPT_FOR) })
			.returning({ id: deletion.id });
		deletionId = kept.id;
		await insertRows(
			tx,
			deletionRow,
			rows.map(({ table, cleared, values }, position) => ({
				organizationId,
				deletionId: kept.id,
				position,
				tableName: table,
				cleared,
				values,
			})),
		);
	}
	// System changes have no user to claim a step. Their deleted rows still belong to the tenant.
	if (isSystemUser(user)) return { changed: true };
	if (final) return { changed: true, final };
	const expiresAt = batch ? null : expiry();
	await tx.insert(undoStep).values({
		...record,
		token,
		operation: operation.name,
		userId: user.id,
		state: state === null ? sql`'null'` : state,
		modules: modules.toSorted(),
		deletionId,
		expiresAt,
	});
	return expiresAt
		? { changed: true, undo: { token, records: 1, runsFor: runsFor(startedAt, expiresAt) } }
		: { changed: true };
}
