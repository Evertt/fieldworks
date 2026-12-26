/**
 * The parts used on an order that aren't in the catalogue (`loose_part`), each a record of its own
 * beside the order's lines: they take no stock. The engineer adds them while the job is under way,
 * without a price, which they neither set nor see; the office adds and prices them until the order
 * is invoiced. One without a price keeps the order from being billed (`OrderCost.open`).
 */
import { and, asc, eq } from "drizzle-orm";

import { orderSubject } from "#lib/activity/index.ts";
import { findEngineerOrder } from "#lib/orders/server/index.ts";
import { editVersion, refuseIfChanged } from "#lib/server/activity/version.ts";
import { idInTenant, inTenant } from "#lib/server/auth/index.ts";
import { db, type Runner, type Transaction } from "#lib/server/db/index.ts";
import { order } from "#lib/server/db/schema.ts";
import { deleteAndLog, orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";
import { saveAndLog } from "#lib/server/save.ts";

import { canTakeLines } from "../api/lines.server.ts";
import type { LoosePartInput } from "../loose/loose-part-schema.ts";
import { fitsUnit } from "../model.ts";
import { loosePart } from "./schema.ts";

/** Who changes them: the office, or the engineer on an order of theirs. */
type Editor = "office" | "engineer";

/** The order's parts outside the catalogue, in the order they were added. */
export const loosePartsOn = (orderId: number, runner: Runner = db) =>
	runner
		.select({
			id: loosePart.id,
			version: editVersion("loose_part", loosePart.id),
			name: loosePart.name,
			quantity: loosePart.quantity,
			unit: loosePart.unit,
			unitPrice: loosePart.unitPrice,
		})
		.from(loosePart)
		.where(and(inTenant(loosePart), eq(loosePart.orderId, orderId)))
		.orderBy(asc(loosePart.id));

/** The order whose parts `by` may change now: a 404 for one that isn't theirs, or why it can't. */
async function orderToChange(tx: Transaction, id: number, by: Editor) {
	if (by === "engineer") return findEngineerOrder(tx, { id }, "work");
	const found = orNotFound(
		await tx
			.select({ id: order.id, number: order.number, status: order.status })
			.from(order)
			.where(idInTenant(order, id)),
		m.orders_not_found_plain(),
	);
	if (!canTakeLines(found.status)) {
		throw new Refused(m.materials_order_unchangeable({ number: found.number }));
	}
	return found;
}

/** The tenant's part `id` (on the order `orderId`, if given), or a 404. */
const findPart = async (tx: Transaction, id: number, orderId?: number) =>
	orNotFound(
		await tx
			.select()
			.from(loosePart)
			.where(
				and(
					idInTenant(loosePart, id),
					orderId === undefined ? undefined : eq(loosePart.orderId, orderId),
				),
			),
		m.materials_loose_not_found(),
	);

/**
 * Refuses to invoice an order with a part that has no price: it may have been added after the order
 * was put on the draft, whose lines keep their amounts, so it has to be put on again to count.
 */
export async function refuseUnpriced(tx: Transaction, orderId: number) {
	const unpriced = (await loosePartsOn(orderId, tx)).filter((part) => part.unitPrice === null);
	if (!unpriced.length) return;
	const parts = unpriced.map((part) => part.name).join(", ");
	throw new Refused(m.materials_loose_blocks_invoice({ parts }));
}

/**
 * Adds a part to an order, or changes the one it names. An engineer's keeps the price the office gave
 * it, unless they make it another part or unit, which the office then prices again. Answers the
 * order's number.
 */
export const saveLoosePart = (input: LoosePartInput, by: Editor) =>
	db.transaction(async (tx) => {
		const { id, version, orderId, ...fields } = input;
		const found = await orderToChange(tx, orderId, by);
		const before = id ? await findPart(tx, id, found.id) : undefined;
		if (!fitsUnit(fields.quantity, fields.unit)) {
			throw new Refused({ path: ["quantity"], message: m.materials_order_whole_pieces() });
		}
		const same = before?.name === fields.name && before.unit === fields.unit;
		const kept = same ? before.unitPrice : null;
		await saveAndLog(tx, loosePart, {
			before,
			version,
			values: {
				...fields,
				orderId: found.id,
				unitPrice: by === "office" ? fields.unitPrice : kept,
			},
			type: "loose_part",
			label: fields.name,
			parent: orderSubject(found),
		});
		return found.number;
	});

/** Takes a part off its order. Answers the order's number. */
export const removeLoosePart = (id: number, version: number | undefined, by: Editor) =>
	db.transaction(async (tx) => {
		const part = await findPart(tx, id);
		const found = await orderToChange(tx, part.orderId, by);
		await refuseIfChanged(tx, { type: "loose_part", id }, version ?? 0);
		await deleteAndLog(loosePart, {
			tx,
			subject: { type: "loose_part", id, label: part.name },
			parent: orderSubject(found),
		});
		return found.number;
	});
