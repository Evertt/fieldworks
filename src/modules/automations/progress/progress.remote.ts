/** An order's own statuses: for the office, for an engineer on it, and for its customer. */
import { and, eq } from "drizzle-orm";
import * as v from "valibot";

import { isDoneOrder } from "#lib/models.ts";
import { findEngineerOrder, orderByNumber } from "#lib/orders/server/index.ts";
import { id, omittableText } from "#lib/schema.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import { currentCustomer, wholeOrder } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { order } from "#lib/server/db/schema.ts";
import { orNotFound } from "#lib/server/records.ts";

import { form, forCustomers, forEngineers, query } from "../remote-functions.ts";
import { giveInField, giveInOffice } from "../server/engine.ts";
import { progressOf } from "../server/progress.ts";
import { progressStatus } from "../server/schema.ts";
import { statuses } from "../server/statuses.ts";

/** The statuses that can be given now, by an engineer or the office. */
const choices = async (by: "office" | "engineer") =>
	(await statuses())
		.filter(({ active, engineers }) => active && (by === "office" || engineers))
		.map(({ id, name, tone }) => ({ id, name, tone }));

const giving = v.object({ orderId: id(), statusId: id(), note: omittableText(500) });

/** An order's statuses, newest first, and those the office can give it. */
export const getOrderProgress = query(v.string(), async (number) => {
	const { id } = await orderByNumber(number);
	return { history: await progressOf(id), choices: await choices("office") };
});

export const giveOrderStatus = form(giving, async ({ orderId, ...input }) => {
	const number = await giveInOffice(orderId, input);
	void getOrderProgress(number).refresh();
});

/** The same for one of the engineer's orders; they give one until it's done. */
export const getFieldProgress = forEngineers.query(v.string(), async (number) => {
	const found = await findEngineerOrder(db, { number });
	return {
		history: await progressOf(found.id),
		choices: isDoneOrder(found.status) ? [] : await choices("engineer"),
	};
});

export const giveFieldStatus = forEngineers.form(giving, async ({ orderId, ...input }) => {
	const number = await giveInField(orderId, input);
	void getFieldProgress(number).refresh();
});

/** The statuses of a customer's order that are meant for customers, without who gave them. */
export const getClientProgress = forCustomers.query(v.string(), async (number) => {
	const theirs = await visibleOrNone("order");
	const found = orNotFound(
		await db
			.select({ id: order.id, whole: wholeOrder(await currentCustomer()) })
			.from(order)
			.where(and(eq(order.number, number), theirs)),
		m.orders_not_found_plain(),
	);
	const history = await progressOf(found.id, eq(progressStatus.customers, true));
	return history.map(({ by: _by, note, ...given }) => ({
		...given,
		note: found.whole ? note : null,
	}));
});
