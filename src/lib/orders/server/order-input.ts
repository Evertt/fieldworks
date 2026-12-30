/**
 * What the order form sends, checked and turned into the order's columns. Creating and editing an
 * order (`./save-order.ts`) share it.
 */
import type * as v from "valibot";

import type { OrderType } from "#lib/models.ts";
import { idInTenant, idsInTenant } from "#lib/server/auth/index.ts";
import type { Transaction } from "#lib/server/db/index.ts";
import { customer, customerSite, engineer, equipment } from "#lib/server/db/schema.ts";
import { refuseOffParts } from "#lib/server/forms.ts";
import { type Problem, Refused } from "#lib/server/refused.ts";

import { appointment } from "../appointment.ts";
import type { orderFields } from "../form/order-schema.ts";
import { offeredOrderTypes } from "../types.ts";
import { checkWindow } from "./creation.ts";
import { tenantOrderTypes } from "./types.ts";

/** The order form's fields, validated. */
export type OrderInput = v.InferOutput<v.ObjectSchema<typeof orderFields, undefined>>;

/**
 * Refuses the form, each problem on its field, if it has a part of a module the tenant doesn't
 * have, names a record that isn't the tenant's or the customer's, has half a time window, or has a
 * type the tenant hid. An order keeps a hidden type it has already (`currentType`). Answers the site
 * the work is at: the one chosen, or else the first unit's.
 */
export async function checkOrderInput(
	tx: Transaction,
	input: OrderInput,
	currentType?: OrderType,
): Promise<number | null> {
	refuseOffParts(input.modules ?? {});
	const { problems, siteId } = await checkReferences(tx, input);
	Refused.check(problems);
	if (Boolean(input.scheduledUntil) !== Boolean(input.untilTime))
		throw new Refused({ path: ["scheduledUntil"], message: m.orders_window_invalid() });
	if (!offeredOrderTypes(tenantOrderTypes(), currentType).includes(input.type))
		throw new Refused({ path: ["type"], message: m.orders_type_hidden_refused() });
	return siteId;
}

/**
 * The form's fields as the order's own columns, with its days and times as moments; refuses a time
 * window that can't be one. What's stored elsewhere is left out: the units, the site and the
 * modules' parts.
 */
export function orderColumns(input: OrderInput) {
	const {
		modules: _modules,
		siteId: _siteId,
		equipmentIds: _equipmentIds,
		scheduledTime,
		untilTime,
		...fields
	} = input;
	const columns = {
		...fields,
		scheduledFor: fields.scheduledFor
			? appointment(fields.scheduledFor, scheduledTime ?? "00:00")
			: null,
		scheduledUntil: fields.scheduledUntil
			? appointment(fields.scheduledUntil, untilTime ?? "00:00")
			: null,
	};
	checkWindow(columns.scheduledFor, columns.scheduledUntil);
	return columns;
}

/** Checks that the order's references exist in the current tenant and belong together. */
async function checkReferences(tx: Transaction, input: OrderInput) {
	const problems: Problem[] = [];
	const [found, units, assignee, site] = await Promise.all([
		tx.query.customer.findFirst({
			columns: { id: true },
			where: idInTenant(customer, input.customerId),
		}),
		input.equipmentIds.length
			? tx
					.select({ id: equipment.id, customerId: equipment.customerId, siteId: equipment.siteId })
					.from(equipment)
					.where(idsInTenant(equipment, input.equipmentIds))
			: [],
		input.engineerId
			? tx.query.engineer.findFirst({
					columns: { id: true },
					where: idInTenant(engineer, input.engineerId),
				})
			: undefined,
		input.siteId
			? tx.query.customerSite.findFirst({
					columns: { customerId: true },
					where: idInTenant(customerSite, input.siteId),
				})
			: undefined,
	]);
	if (input.siteId && site?.customerId !== input.customerId)
		problems.push({ path: ["siteId"], message: m.orders_site_invalid() });
	if (!found) problems.push({ path: ["customerId"], message: m.orders_unknown_customer() });
	// Another tenant's unit isn't found: it's no unit of this customer's either.
	const ownerOf = new Map(units.map((unit) => [unit.id, unit.customerId]));
	if (input.equipmentIds.some((unit) => ownerOf.get(unit) !== input.customerId)) {
		problems.push({ path: ["equipmentIds"], message: m.orders_units_other_customer() });
	}
	if (input.engineerId && !assignee) {
		problems.push({ path: ["engineerId"], message: m.orders_unknown_engineer() });
	}
	return {
		problems,
		siteId: input.siteId ?? units.find((u) => u.id === input.equipmentIds[0])?.siteId ?? null,
	};
}
