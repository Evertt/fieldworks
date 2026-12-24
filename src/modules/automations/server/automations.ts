/** The tenant's automations, which managers keep on the settings page, and what they last did. */
import { asc, desc } from "drizzle-orm";

import { recordActivity, type Subject } from "#lib/server/activity/index.ts";
import { currentTenant, idInTenant, inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { order } from "#lib/server/db/schema.ts";
import { defineRemoval, orNotFound } from "#lib/server/records.ts";

import type { AutomationInput } from "../settings/schemas.ts";
import { automation, automationRun } from "./schema.ts";
import { findStatus } from "./statuses.ts";

const subject = (rule: { id: number; name: string }): Subject & { id: number } => ({
	type: "automation",
	id: rule.id,
	label: rule.name,
});

/** The tenant's automations, by name. */
export const automations = () =>
	db.select().from(automation).where(inTenant(automation)).orderBy(asc(automation.name));

/** What the tenant's automations last did, the newest first. */
export const lastRuns = () =>
	db
		.select({
			id: automationRun.id,
			name: automation.name,
			number: order.number,
			state: automationRun.state,
			problem: automationRun.problem,
			at: automationRun.createdAt,
		})
		.from(automationRun)
		.innerJoin(...tenantJoin(automation, automationRun.automationId))
		.innerJoin(...tenantJoin(order, automationRun.orderId))
		.where(inTenant(automationRun))
		.orderBy(desc(automationRun.id))
		.limit(20);

/** The form's fields as the table keeps them; the statuses it names must be the tenant's. */
async function columns(tx: Transaction, { when, days, direction, ...input }: AutomationInput) {
	if (when.trigger === "status") await findStatus(tx, when.of);
	if (input.setStatusId) await findStatus(tx, input.setStatusId);
	return {
		...input,
		trigger: when.trigger,
		orderStatus: when.trigger === "order" ? when.of : null,
		statusId: when.trigger === "status" ? when.of : null,
		dateField: when.trigger === "date" ? when.of : null,
		days: when.trigger === "date" ? (direction === "before" ? -days : days) : 0,
	};
}

export function createAutomation(input: AutomationInput) {
	const { organizationId } = currentTenant();
	return db.transaction(async (tx) => {
		const values = await columns(tx, input);
		const [created] = await tx
			.insert(automation)
			.values({ ...values, organizationId })
			.returning({ id: automation.id });
		await recordActivity(tx, {
			action: "created",
			subject: subject({ id: created.id, name: input.name }),
		});
	});
}

export function updateAutomation(id: number, input: AutomationInput) {
	return db.transaction(async (tx) => {
		const before = orNotFound(
			await tx.select().from(automation).where(idInTenant(automation, id)),
			m.automations_not_found(),
		);
		const after = await columns(tx, input);
		await tx.update(automation).set(after).where(idInTenant(automation, id));
		await recordActivity(tx, {
			action: "updated",
			subject: subject({ id, name: input.name }),
			before,
			after,
		});
	});
}

/** Deletes the tenant's automation `id`, with what it did. */
export const removeAutomation = defineRemoval({
	table: automation,
	find: async (tx, id) => {
		const [found] = await tx
			.select({ id: automation.id, name: automation.name })
			.from(automation)
			.where(idInTenant(automation, id));
		return found;
	},
	notFound: m.automations_not_found,
	subject,
});
