/**
 * The time registered on an order (`order_time`), by its engineer in the engineer portal and by the
 * office on the order's page. Who may read or change an entry is the access registry's
 * (`order_time`, a part of `order`): an engineer changes their own on their orders, from the start
 * of the job until it's invoiced (`fieldActions()`'s `time`); the office changes any until then.
 * Every change adds the entries up again into `order.laborHours`, which the price follows.
 */
import { and, asc, eq, sql } from "drizzle-orm";

import { orderSubject } from "#lib/activity/index.ts";
import { formatDate } from "#lib/i18n/format.ts";
import { isEditableOrder, isAwaitingAcceptance } from "#lib/models.ts";
import { visible, visibleOrNone } from "#lib/server/access/index.ts";
import { audienceOf } from "#lib/server/access/viewer.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { refuseIfChanged } from "#lib/server/activity/version.ts";
import {
	asWorker,
	currentTenant,
	idInTenant,
	inTenant,
	tenantJoin,
} from "#lib/server/auth/index.ts";
import { db, type Runner, type Transaction } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { activity, engineer, order, orderTime } from "#lib/server/db/schema.ts";
import { deleteAndLog, orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";

import { acceptFirst, notEditable } from "../lifecycle.ts";
import {
	hoursOf,
	MAX_WORK_MINUTES,
	minutesBetween,
	payableMinutes,
	type TimeInput,
	timeTotals,
	type Visit,
} from "../time/time.ts";
import { findEngineerOrder } from "./field.ts";
import { refusedWhole, saveOrderParts } from "./hooks.ts";

/** Whether any time is registered on the order: its hours are then the entries' sum. */
export const hasTime = async (runner: Runner, orderId: number) =>
	!!(await runner.query.orderTime.findFirst({
		columns: { id: true },
		where: and(eq(orderTime.orderId, orderId), inTenant(orderTime)),
	}));

/** The order `id` whose time the viewer may change now, in `tx`: a 404, or why it can't change. */
async function orderToTime(tx: Transaction, id: number) {
	const columns = { id: true, number: true, status: true, engineerId: true } as const;
	if (audienceOf() === "engineer") await findEngineerOrder(tx, { id }, "time");
	const theirs = await visible("order", "change");
	const found = orNotFound(
		theirs &&
			(await tx.query.order.findFirst({ columns, where: and(idInTenant(order, id), theirs) })),
		m.orders_not_found_plain(),
	);
	if (isAwaitingAcceptance(found.status)) throw new Refused(acceptFirst(found.number));
	if (!isEditableOrder(found.status)) throw new Refused(notEditable(found.number, "changed"));
	return found;
}

/** The entry `id` of the order `orderId` that the viewer may change, or a 404. */
async function entryToChange(tx: Transaction, id: number, orderId?: number) {
	const theirs = orNotFound(await visible("order_time", "change"), m.orders_time_not_found());
	const [found] = await tx
		.select()
		.from(orderTime)
		.where(
			and(
				idInTenant(orderTime, id),
				orderId === undefined ? undefined : eq(orderTime.orderId, orderId),
				theirs,
			),
		);
	return orNotFound(found, m.orders_time_not_found());
}

/** An entry in the log: by who worked and when, on its order. */
const timeSubjects = (
	entry: { id: number; workerName: string; day: Temporal.PlainDate },
	parent: { id: number; number: string },
) => ({
	subject: {
		type: "order_time" as const,
		id: entry.id,
		label: `${entry.workerName}, ${formatDate(entry.day)}`,
	},
	parent: orderSubject(parent),
});

/** Sets the order's hours to what its entries add up to. */
async function addUp(tx: Transaction, found: Awaited<ReturnType<typeof orderToTime>>) {
	const orderId = found.id;
	const entries = await tx
		.select()
		.from(orderTime)
		.where(and(eq(orderTime.orderId, orderId), inTenant(orderTime)));
	await tx
		.update(order)
		.set({ laborHours: Math.max(0, hoursOf(timeTotals(entries).payable)) })
		.where(idInTenant(order, orderId));
	if (found.status === "completed")
		await saveOrderParts({ tx, order: found, from: found.status, status: found.status }).catch(
			refusedWhole,
		);
}

/** How long the work took, by its times; `kept` for an entry that never had any. */
function workMinutesOf(input: TimeInput, kept: number) {
	const { workStart, workEnd, breakMinutes } = input;
	if (!workStart && !workEnd) return kept;
	if (!workStart)
		throw new Refused({ path: ["workStart"], message: m.orders_time_start_missing() });
	if (!workEnd) throw new Refused({ path: ["workEnd"], message: m.orders_time_end_missing() });
	const present = minutesBetween(workStart, workEnd);
	if (present > MAX_WORK_MINUTES)
		throw new Refused({ path: ["workEnd"], message: m.orders_time_too_long() });
	if (breakMinutes > present)
		throw new Refused({ path: ["breakMinutes"], message: m.orders_time_break_too_long() });
	return present - breakMinutes;
}

/** Who worked, as the office chose, or the order's engineer. */
async function workerOf(
	tx: Transaction,
	chosen: number | null,
): Promise<{ engineerId: number; workerName: string }> {
	const [found] = chosen
		? await tx
				.select({ engineerId: engineer.id, workerName: engineer.name })
				.from(engineer)
				.where(idInTenant(engineer, chosen))
		: [];
	if (!found) throw new Refused({ path: ["engineerId"], message: m.orders_time_choose_engineer() });
	return found;
}

/** Registers time on an order, or changes an entry (`entryId`). Answers the order's number. */
export const saveTime = (input: TimeInput) =>
	db.transaction(async (tx) => {
		const { organizationId, user } = currentTenant();
		const found = await orderToTime(tx, input.orderId);
		const before = input.entryId ? await entryToChange(tx, input.entryId, found.id) : undefined;
		if (before && input.version !== undefined)
			await refuseIfChanged(tx, { type: "order_time", id: before.id }, input.version);
		const office = audienceOf() === "office";
		const correctionMinutes = office ? input.correctionMinutes : (before?.correctionMinutes ?? 0);
		const {
			version: _version,
			orderId: _order,
			entryId: _entry,
			engineerId: chosen,
			...fields
		} = input;
		// Whose it is only changes when the office says so.
		const worker =
			before && (!office || !chosen || chosen === before.engineerId)
				? { engineerId: before.engineerId, workerName: before.workerName }
				: office
					? await workerOf(tx, chosen ?? found.engineerId)
					: await asWorker();
		const values = {
			...fields,
			...worker,
			// Only time taken over from elsewhere has a duration without times.
			workMinutes: workMinutesOf(input, before && !before.workStart ? before.workMinutes : 0),
			extraUnforeseen: input.extraMinutes > 0 && input.extraUnforeseen,
			correctionMinutes,
			...(correctionMinutes !== (before?.correctionMinutes ?? 0) && { correctedBy: user.id }),
		};
		if (input.extraMinutes && !input.extraDescription) {
			throw new Refused({ path: ["extraDescription"], message: m.orders_time_extra_missing() });
		}
		if (payableMinutes(values) < 0) {
			throw new Refused({ path: ["correctionMinutes"], message: m.orders_time_below_zero() });
		}
		const travel = values.travelToMinutes + values.travelBackMinutes;
		if (!values.workMinutes && !values.extraMinutes && !travel) {
			throw new Refused({ path: ["workStart"], message: m.orders_time_nothing() });
		}
		if (before) {
			await tx.update(orderTime).set(values).where(idInTenant(orderTime, before.id));
			await recordActivity(tx, {
				action: "updated",
				...timeSubjects({ ...before, ...values }, found),
				before,
				after: values,
				ignore: ["workerName", "correctedBy"],
			});
		} else {
			const [{ id }] = await tx
				.insert(orderTime)
				.values({ ...values, organizationId, orderId: found.id })
				.returning({ id: orderTime.id });
			await recordActivity(tx, {
				action: "created",
				...timeSubjects({ id, ...values }, found),
			});
		}
		await addUp(tx, found);
		return found.number;
	});

/** Deletes an entry. Answers the order's number. */
export const removeTime = (id: number, version?: number) =>
	db.transaction(async (tx) => {
		const entry = await entryToChange(tx, id);
		const found = await orderToTime(tx, entry.orderId);
		if (version !== undefined) await refuseIfChanged(tx, { type: "order_time", id }, version);
		await deleteAndLog(orderTime, { tx, ...timeSubjects(entry, found) });
		await addUp(tx, found);
		return found.number;
	});

/** The time registered on the orders, oldest first, each with whether the viewer may change it. */
export async function timeOf(orderIds: number[]) {
	const [seen, changed] = await Promise.all([
		visibleOrNone("order_time"),
		visible("order_time", "change"),
	]);
	const rows = await db
		.select({
			orderId: orderTime.orderId,
			id: orderTime.id,
			version: sql<number>`(select coalesce(max(${activity.id}),0) from ${activity} where ${inTenant(activity)} and ${activity.subjectType}='order_time' and ${activity.subjectId}=cast(${orderTime.id} as text))`,
			engineerId: orderTime.engineerId,
			worker: sql<string>`coalesce(${engineer.name}, ${orderTime.workerName})`,
			day: orderTime.day,
			workStart: orderTime.workStart,
			workEnd: orderTime.workEnd,
			breakMinutes: orderTime.breakMinutes,
			workMinutes: orderTime.workMinutes,
			travelToMinutes: orderTime.travelToMinutes,
			travelBackMinutes: orderTime.travelBackMinutes,
			distanceTo: orderTime.distanceTo,
			distanceBack: orderTime.distanceBack,
			extraMinutes: orderTime.extraMinutes,
			extraDescription: orderTime.extraDescription,
			extraUnforeseen: orderTime.extraUnforeseen,
			correctionMinutes: orderTime.correctionMinutes,
			own: changed ? sql<number>`case when ${changed} then 1 else 0 end` : sql<number>`0`,
		})
		.from(orderTime)
		.leftJoin(...tenantJoin(engineer, orderTime.engineerId))
		.where(and(inList(orderTime.orderId, orderIds), inTenant(orderTime), seen))
		.orderBy(asc(orderTime.day), asc(orderTime.workStart), asc(orderTime.id));
	return rows.map(({ own, ...row }) => ({ ...row, changeable: Boolean(own) }));
}

/** When the engineer last set out for the order and started it, from its log, for `suggestEntry()`. */
export async function visitOf(found: {
	id: number;
	completedAt: Temporal.Instant | null;
}): Promise<Visit> {
	const rows = await db
		.select({
			action: activity.action,
			at: sql<number>`max(${activity.createdAt})`.mapWith(activity.createdAt),
		})
		.from(activity)
		.where(
			and(
				inTenant(activity),
				eq(activity.subjectType, "order"),
				eq(activity.subjectId, String(found.id)),
				inList(activity.action, ["departed", "work_started"]),
			),
		)
		.groupBy(activity.action);
	const at = (action: string) =>
		(rows.find((row) => row.action === action)?.at as Temporal.Instant | undefined) ?? null;
	return {
		departedAt: at("departed"),
		startedAt: at("work_started"),
		completedAt: found.completedAt,
	};
}
