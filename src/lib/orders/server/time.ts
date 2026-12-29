/**
 * The time registered on an order (`order_time`), by its engineer in the engineer portal and by the
 * office on the order's page. Who may read or change an entry is the access registry's
 * (`order_time`, a part of `order`): an engineer changes their own on their orders, from the start
 * of the job until it's invoiced (`fieldActions()`'s `time`); the office changes any until then.
 * Every change adds the entries up again into `order.laborHours`, which the price follows.
 */
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";

import { orderSubject } from "#lib/activity/index.ts";
import { dayOf } from "#lib/dates.ts";
import { formatDate } from "#lib/i18n/format.ts";
import { isEditableOrder, isAwaitingAcceptance } from "#lib/models.ts";
import { visible, visibleOrNone } from "#lib/server/access/index.ts";
import { audienceOf } from "#lib/server/access/viewer.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { editVersion, refuseIfChanged } from "#lib/server/activity/version.ts";
import {
	asWorker,
	currentTenant,
	idInTenant,
	inTenant,
	tenantJoin,
} from "#lib/server/auth/index.ts";
import { withTenantRefs } from "#lib/server/db/columns.ts";
import { db, type Runner, type Transaction } from "#lib/server/db/index.ts";
import { inList, insertRows } from "#lib/server/db/parameters.ts";
import {
	activity,
	depot,
	engineer,
	manualDistance,
	order,
	orderTime,
	orderTimeReturn,
} from "#lib/server/db/schema.ts";
import { deleteAndLog, orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";

import { acceptFirst, notEditable } from "../lifecycle.ts";
import {
	hoursOf,
	labourBasis,
	minutesBetween,
	payableMinutes,
	recordsLabour,
	type TimeInput,
	type Visit,
} from "../time/time.ts";
import { forgetCorrectedLegs, manualLegs } from "./distance-history.ts";
import { findEngineerOrder } from "./field.ts";
import { companyLegWriter, refusedWhole, orderHoursChanged } from "./hooks.ts";
import { allocateOutbound } from "./journey.ts";

/** Legacy engineer clients cannot edit the raw total once any time has been registered. */
export const hasTime = async (runner: Runner, orderId: number) =>
	!!(await runner.query.orderTime.findFirst({
		columns: { id: true },
		where: and(eq(orderTime.orderId, orderId), inTenant(orderTime)),
	}));

const labourEntries = (runner: Runner, orderId: number) =>
	runner
		.select({
			workMinutes: orderTime.workMinutes,
			extraMinutes: orderTime.extraMinutes,
			correctionMinutes: orderTime.correctionMinutes,
		})
		.from(orderTime)
		.where(and(eq(orderTime.orderId, orderId), inTenant(orderTime)));

/** The office can reconcile entered hours while only travel has been registered. */
export const hasLabour = async (runner: Runner, orderId: number) =>
	(await labourEntries(runner, orderId)).some(recordsLabour);

/** The order `id` whose time the viewer may change now, in `tx`: a 404, or why it can't change. */
async function orderToTime(tx: Transaction, id: number, expected?: string) {
	const columns = {
		id: true,
		number: true,
		status: true,
		engineerId: true,
		laborHours: true,
	} as const;
	if (audienceOf() === "engineer") await findEngineerOrder(tx, { id }, "time");
	const theirs = await visible("order", "change");
	const found = orNotFound(
		theirs &&
			(await tx.query.order.findFirst({ columns, where: and(idInTenant(order, id), theirs) })),
		m.orders_not_found_plain(),
	);
	if (isAwaitingAcceptance(found.status)) throw new Refused(acceptFirst(found.number));
	if (!isEditableOrder(found.status)) throw new Refused(notEditable(found.number, "changed"));
	const basis = labourBasis(found.laborHours, await labourEntries(tx, id));
	if (expected !== undefined && expected !== basis.key) throw new Refused(m.orders_time_stale());
	return { ...found, basis, previewed: expected !== undefined };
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
	const entries = await labourEntries(tx, orderId);
	// Travel alone does not replace manually entered hours. Only replace them
	// when the client showed the same total that we checked in this transaction.
	if (found.basis.typed) {
		if (!entries.some(recordsLabour)) return;
		if (!found.previewed) throw new Refused(m.orders_time_stale());
	}
	const hours = Math.max(0, hoursOf(labourBasis(0, entries).minutes));
	await tx.update(order).set({ laborHours: hours }).where(idInTenant(order, orderId));
	if (found.status === "completed")
		await orderHoursChanged({ tx, orderId, hours }).catch(refusedWhole);
}

/** How long the work took, by its times; `kept` for an entry that never had any. */
function workMinutesOf(input: TimeInput, kept: number) {
	const { workStart, workEnd, breakMinutes } = input;
	return workStart && workEnd ? minutesBetween(workStart, workEnd) - breakMinutes : kept;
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

/** Declared only by the engineer. A legacy edit without a choice leaves the destination alone. */
async function declareReturn(
	tx: Transaction,
	entryId: number,
	choice: TimeInput["declaredReturn"],
) {
	if (!choice) return false;
	const { organizationId } = currentTenant();
	const depotId = choice === "other" ? null : choice;
	const [current] = await tx
		.select({ depotId: orderTimeReturn.depotId })
		.from(orderTimeReturn)
		.where(and(inTenant(orderTimeReturn), eq(orderTimeReturn.entryId, entryId)));
	if (current?.depotId === depotId) return false;
	if (depotId)
		orNotFound(
			await tx.query.depot.findFirst({ columns: { id: true }, where: idInTenant(depot, depotId) }),
			m.common_error_not_found(),
		);
	const refs = withTenantRefs(organizationId, { depotId });
	await tx
		.insert(orderTimeReturn)
		.values({ organizationId, entryId, ...refs })
		.onConflictDoUpdate({ target: orderTimeReturn.entryId, set: refs });
	return true;
}

/** Registers time on an order, or changes an entry (`entryId`). Answers the order's number. */
export const saveTime = (input: TimeInput) => db.transaction((tx) => saveTimeIn(tx, input));

/** Both the manual form and the engineer's reviewed proposal write the same entry. */
export async function saveTimeIn(tx: Transaction, input: TimeInput) {
	const { organizationId, user } = currentTenant();
	const found = await orderToTime(tx, input.orderId, input.laborBasis);
	const before = input.entryId ? await entryToChange(tx, input.entryId, found.id) : undefined;
	if (before && input.version !== undefined)
		await refuseIfChanged(tx, { type: "order_time", id: before.id }, input.version);
	const office = audienceOf() === "office";
	const correctionMinutes = office ? input.correctionMinutes : (before?.correctionMinutes ?? 0);
	const {
		version: _version,
		laborBasis: _basis,
		orderId: _order,
		entryId: _entry,
		engineerId: chosen,
		manualTo: _manualTo,
		manualBack: _manualBack,
		declaredReturn,
		confirmOutbound,
		previousSiteId,
		travelPolicy,
		...fields
	} = input;
	// Whose it is only changes when the office says so.
	const worker =
		before && (!office || !chosen || chosen === before.engineerId)
			? { engineerId: before.engineerId, workerName: before.workerName }
			: office
				? await workerOf(tx, chosen ?? found.engineerId)
				: await asWorker();
	if ((office || before) && (travelPolicy || previousSiteId))
		throw new Refused(m.orders_trip_changed());
	if (before?.outboundAllocation === "hours" && (fields.travelToMinutes || fields.distanceTo))
		throw new Refused(m.orders_trip_hours());
	const review = office && before?.outboundAllocation === "review";
	if (
		review &&
		!confirmOutbound &&
		(before.travelToMinutes !== fields.travelToMinutes || before.distanceTo !== fields.distanceTo)
	)
		throw new Refused({ path: ["confirmOutbound"], message: m.orders_trip_confirm() });
	const added =
		!before || (!before.outboundAllocation && !before.travelToMinutes && !before.distanceTo);
	const leg = !office && added ? await allocateOutbound(tx, input) : undefined;
	if (
		!leg?.record &&
		worker.engineerId &&
		(fields.travelToMinutes || fields.distanceTo) &&
		(!before ||
			!before.day.equals(input.day) ||
			before.engineerId !== worker.engineerId ||
			(!before.travelToMinutes && !before.distanceTo))
	)
		await companyLegWriter()?.checkUnlinked(tx, found.id, worker.engineerId, input.day);
	const reassigned = before && before.engineerId !== worker.engineerId;
	if (before?.outboundAllocation === "hours" && (reassigned || !before.day.equals(input.day))) {
		const destination = companyLegWriter();
		if (!destination || !before.engineerId) throw new Refused(m.orders_trip_move_unavailable());
		await destination.move(tx, {
			entryId: before.id,
			engineerId: before.engineerId,
			workerName: before.workerName,
			day: reassigned ? null : input.day,
		});
	}
	const values = {
		...fields,
		...(reassigned && before.outboundAllocation === "hours" && { outboundAllocation: null }),
		...(leg && { outboundAllocation: leg.allocation }),
		...(leg?.record && { travelToMinutes: 0, distanceTo: 0 }),
		...(review && confirmOutbound && { outboundAllocation: "order" as const }),
		...worker,
		// Only time taken over from elsewhere has a duration without times.
		workMinutes: workMinutesOf(input, before && !before.workStart ? before.workMinutes : 0),
		extraUnforeseen: input.extraMinutes > 0 && input.extraUnforeseen,
		correctionMinutes,
		...(correctionMinutes !== (before?.correctionMinutes ?? 0) && { correctedBy: user.id }),
	};
	if (payableMinutes(values) < 0) {
		throw new Refused({ path: ["correctionMinutes"], message: m.orders_time_below_zero() });
	}
	const travel = values.travelToMinutes + values.travelBackMinutes;
	if (
		!values.workMinutes &&
		!values.extraMinutes &&
		!travel &&
		!(leg?.record && values.distanceBack)
	) {
		// A standalone internal drive must not create even an empty order entry:
		// service charges count a call-out once per order with time.
		if (leg?.record) {
			await leg.record();
			return found.number;
		}
		throw new Refused({ path: ["workStart"], message: m.orders_time_nothing() });
	}
	if (before) {
		await forgetCorrectedLegs(tx, before, values);
		let changedReturn = false;
		if (reassigned || (!values.travelBackMinutes && !values.distanceBack)) {
			await tx
				.delete(orderTimeReturn)
				.where(and(inTenant(orderTimeReturn), eq(orderTimeReturn.entryId, before.id)));
		} else if (!office) {
			changedReturn = await declareReturn(tx, before.id, declaredReturn);
		}
		await tx.update(orderTime).set(values).where(idInTenant(orderTime, before.id));
		const subjects = timeSubjects({ ...before, ...values }, found);
		const logged = await recordActivity(tx, {
			action: "updated",
			...subjects,
			before,
			after: values,
			ignore: ["workerName", "correctedBy"],
		});
		if (changedReturn && !logged) await recordActivity(tx, { action: "updated", ...subjects });
	} else {
		const legs =
			office || !worker.engineerId
				? []
				: await manualLegs(tx, leg?.record ? { ...input, manualTo: undefined } : input);
		const [{ id }] = await tx
			.insert(orderTime)
			.values({ ...values, organizationId, orderId: found.id })
			.returning({ id: orderTime.id });
		await leg?.record?.(id);
		if (!office && (values.travelBackMinutes || values.distanceBack))
			await declareReturn(tx, id, declaredReturn);
		if (worker.engineerId && legs.length) {
			const entry = {
				organizationId,
				entryId: id,
				engineerId: worker.engineerId,
				day: input.day,
			};
			await insertRows(
				tx,
				manualDistance,
				legs.map((leg) => ({ ...entry, ...leg })),
			);
		}
		await recordActivity(tx, {
			action: "created",
			...timeSubjects({ id, ...values }, found),
		});
	}
	await addUp(tx, found);
	return found.number;
}

/** Deletes an entry. Answers the order's number. */
export const removeTime = (id: number, version?: number, laborBasis?: string) =>
	db.transaction(async (tx) => {
		const entry = await entryToChange(tx, id);
		const found = await orderToTime(tx, entry.orderId, laborBasis);
		if (version !== undefined) await refuseIfChanged(tx, { type: "order_time", id }, version);
		await deleteAndLog(orderTime, { tx, ...timeSubjects(entry, found) });
		await addUp(tx, found);
		return found.number;
	});

/** The time registered on the orders, oldest first, each with whether the viewer may change it. */
export async function timeOf(orderIds: number[], runner: Runner = db) {
	const [seen, changed] = await Promise.all([
		visibleOrNone("order_time"),
		visible("order_time", "change"),
	]);
	const rows = await runner
		.select({
			orderId: orderTime.orderId,
			id: orderTime.id,
			version: editVersion("order_time", orderTime.id),
			engineerId: orderTime.engineerId,
			worker: sql<string>`coalesce(${engineer.name}, ${orderTime.workerName})`,
			day: orderTime.day,
			workStart: orderTime.workStart,
			workEnd: orderTime.workEnd,
			breakMinutes: orderTime.breakMinutes,
			workMinutes: orderTime.workMinutes,
			outboundAllocation: orderTime.outboundAllocation,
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
	return rows.map(({ own, outboundAllocation, ...row }) => ({
		...row,
		...(outboundAllocation && { outboundAllocation }),
		changeable: Boolean(own),
	}));
}

/** When the engineer last set out for the order and started it, from its log, for `suggestEntry()`. */
export async function visitOf(
	found: {
		id: number;
		completedAt: Temporal.Instant | null;
	},
	runner: Runner = db,
): Promise<Visit> {
	const [latest, prior] = await runner
		.select({
			action: activity.action,
			at: activity.createdAt,
			actor: activity.userId,
		})
		.from(activity)
		.where(
			and(
				inTenant(activity),
				eq(activity.subjectType, "order"),
				eq(activity.subjectId, String(found.id)),
				inList(activity.action, ["departed", "work_started"]),
				isNull(activity.undoneAt),
			),
		)
		.orderBy(desc(activity.id))
		.limit(2);
	// A colleague's transition ends the sequence too. Filtering by actor in SQL
	// could pair my start with a departure from a different visit.
	const actor = currentTenant().user.id;
	const startedAt = latest?.action === "work_started" && latest.actor === actor ? latest.at : null;
	const departedAt =
		startedAt &&
		prior?.action === "departed" &&
		prior.actor === actor &&
		dayOf(prior.at).equals(dayOf(startedAt)) &&
		Temporal.Instant.compare(prior.at, startedAt) <= 0
			? prior.at
			: null;
	return { departedAt, startedAt, completedAt: found.completedAt };
}
