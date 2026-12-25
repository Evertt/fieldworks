/**
 * The engineers who work on an order besides its own (`order_colleague`): the order is in their
 * portal as well (`engineerOrders()`). The office sets them on the order's page.
 */
import { and, asc, eq, isNull, ne, not, or } from "drizzle-orm";

import { orderSubject } from "#lib/activity/index.ts";
import { isAwaitingAcceptance, isEditableOrder } from "#lib/models.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { refuseIfChanged } from "#lib/server/activity/version.ts";
import {
	currentTenant,
	idInTenant,
	idsInTenant,
	engineersOwn,
	inTenant,
	tenantJoin,
	isOn,
} from "#lib/server/auth/index.ts";
import { db, type Transaction, type Runner } from "#lib/server/db/index.ts";
import { inList, insertRows } from "#lib/server/db/parameters.ts";
import { engineer, order, orderColleague, orderWorkerDays } from "#lib/server/db/schema.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";

import { acceptFirst, notEditable } from "../lifecycle.ts";

/** The colleagues on the orders, by name, without an order's own engineer. */
export const colleaguesOf = (orderIds: readonly number[], runner: Runner = db) =>
	runner
		.select({
			orderId: orderColleague.orderId,
			id: engineer.id,
			name: engineer.name,
			phone: engineer.phone,
		})
		.from(orderColleague)
		.innerJoin(...tenantJoin(engineer, orderColleague.engineerId))
		.innerJoin(...tenantJoin(order, orderColleague.orderId))
		.where(
			and(
				inList(orderColleague.orderId, orderIds),
				inTenant(orderColleague),
				or(isNull(order.engineerId), ne(engineer.id, order.engineerId)),
			),
		)
		.orderBy(asc(engineer.name));

/** Who works on the order with the signed-in engineer: the others among its engineer and colleagues. */
export const alongside = async (orderId: number) =>
	db
		.select({ id: engineer.id, name: engineer.name, phone: engineer.phone })
		.from(order)
		.innerJoin(engineer, and(inTenant(engineer), isOn(engineer.id)))
		.where(and(idInTenant(order, orderId), not(await engineersOwn(engineer.id))))
		.orderBy(asc(engineer.name));

/** The order, if the office may change who does it and when; `version` is the one it was shown at. */
export async function editableOrder(tx: Transaction, id: number, version?: number) {
	const found = orNotFound(
		await tx.query.order.findFirst({ where: idInTenant(order, id) }),
		m.orders_not_found_plain(),
	);
	if (isAwaitingAcceptance(found.status)) throw new Refused(acceptFirst(found.number));
	if (!isEditableOrder(found.status)) throw new Refused(notEditable(found.number, "changed"));
	if (version !== undefined) await refuseIfChanged(tx, { type: "order", id }, version);
	return found;
}

/** Sets who works on the order besides its engineer. Answers its number. */
export const setColleagues = (id: number, engineerIds: readonly number[], version?: number) =>
	db.transaction((tx) => setOrderColleagues(tx, id, engineerIds, version));

export async function setOrderColleagues(
	tx: Transaction,
	id: number,
	engineerIds: readonly number[],
	version?: number,
) {
	const { organizationId } = currentTenant();
	const found = await editableOrder(tx, id, version);
	const chosen = [...new Set(engineerIds)]
		.filter((one) => one !== found.engineerId)
		.sort((a, b) => a - b);
	const had = (await colleaguesOf([id], tx)).map((one) => one.id).sort((a, b) => a - b);
	if (found.engineerId === null && chosen.some((one) => !had.includes(one)))
		throw new Refused(m.orders_colleagues_engineer_first());
	const known = chosen.length
		? await tx
				.select({ id: engineer.id, name: engineer.name, active: engineer.active })
				.from(engineer)
				.where(idsInTenant(engineer, chosen))
		: [];
	if (known.length !== chosen.length) throw new Refused(m.orders_unknown_engineer());
	// Someone who left the company stays on the orders they were on.
	const inactive = known.find((one) => !one.active && !had.includes(one.id));
	if (inactive) throw new Refused(m.orders_engineer_inactive({ name: inactive.name }));
	await tx
		.delete(orderColleague)
		.where(and(eq(orderColleague.orderId, id), inTenant(orderColleague)));
	await insertRows(
		tx,
		orderColleague,
		chosen.map((engineerId) => ({ organizationId, orderId: id, engineerId })),
	);
	// Who comes or comes back works on it every day, until someone says otherwise.
	const changed = [
		...had.filter((one) => !chosen.includes(one)),
		...chosen.filter((one) => !had.includes(one)),
	];
	await tx
		.delete(orderWorkerDays)
		.where(
			and(
				eq(orderWorkerDays.orderId, id),
				inTenant(orderWorkerDays),
				inList(orderWorkerDays.engineerId, changed),
			),
		);
	await recordActivity(tx, {
		action: "updated",
		subject: orderSubject(found),
		before: { colleagueIds: had },
		after: { colleagueIds: chosen },
	});
	return found.number;
}
