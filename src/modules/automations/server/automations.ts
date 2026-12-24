/** The tenant's automations, which managers keep on the settings page, and what they last did. */
import { and, asc, desc, eq } from "drizzle-orm";

import { recordActivity, type Subject } from "#lib/server/activity/index.ts";
import {
	currentTenant,
	idInTenant,
	idsInTenant,
	inTenant,
	tenantJoin,
} from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { insertRows } from "#lib/server/db/parameters.ts";
import { customer, order } from "#lib/server/db/schema.ts";
import { defineRemoval, orNotFound } from "#lib/server/records.ts";

import type { AutomationInput } from "../settings/schemas.ts";
import { ruleFromForm, ruleFromRow } from "./rule.ts";
import { automation, automationCustomer, automationRun } from "./schema.ts";
import { findStatus } from "./statuses.ts";

const subject = (rule: { id: number; name: string }): Subject & { id: number } => ({
	type: "automation",
	id: rule.id,
	label: rule.name,
});

/** The tenant's automations, by name. */
export async function automations() {
	const rules = await db
		.select()
		.from(automation)
		.where(inTenant(automation))
		.orderBy(asc(automation.name));
	const links = await db.select().from(automationCustomer).where(inTenant(automationCustomer));
	const byRule = Map.groupBy(links, (r) => r.automationId);
	return rules.map((rule) => ({
		id: rule.id,
		name: rule.name,
		enabled: rule.enabled,
		onlyTypes: rule.onlyTypes,
		onlyPriorities: rule.onlyPriorities,
		limitCustomers: rule.limitCustomers,
		...ruleFromRow(rule),
		draft: { subject: rule.subject, body: rule.body },
		customerIds: (byRule.get(rule.id) ?? []).map((r) => r.customerId),
	}));
}
export const customerOptions = () =>
	db
		.select({ id: customer.id, name: customer.name, code: customer.code })
		.from(customer)
		.where(inTenant(customer))
		.orderBy(asc(customer.name));

async function saveCustomers(tx: Transaction, automationId: number, ids: number[]) {
	const organizationId = currentTenant().organizationId;
	const customerIds = [...new Set(ids)];
	if (customerIds.length) {
		const found = await tx
			.select({ id: customer.id })
			.from(customer)
			.where(idsInTenant(customer, customerIds));
		orNotFound(found.length === customerIds.length ? found : [], m.customers_not_found());
	}
	await tx
		.delete(automationCustomer)
		.where(and(inTenant(automationCustomer), eq(automationCustomer.automationId, automationId)));
	await insertRows(
		tx,
		automationCustomer,
		customerIds.map((customerId) => ({ organizationId, automationId, customerId })),
	);
}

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
async function columns(tx: Transaction, input: AutomationInput) {
	const { trigger, mail, alert, setStatusId } = ruleFromForm(input);
	if (trigger.kind === "status") await findStatus(tx, trigger.of);
	if (setStatusId) await findStatus(tx, setStatusId);
	return {
		name: input.name,
		enabled: input.enabled,
		onlyTypes: input.onlyTypes,
		onlyPriorities: input.onlyPriorities,
		limitCustomers: input.customerIds.length > 0,
		trigger: trigger.kind,
		orderStatus: trigger.kind === "order" ? trigger.of : null,
		statusId: trigger.kind === "status" ? trigger.of : null,
		dateField: trigger.kind === "date" ? trigger.of : null,
		days: trigger.kind === "date" ? trigger.days : 0,
		alert,
		setStatusId,
		...(mail ?? {
			toCustomer: false,
			toReporter: false,
			toEngineers: false,
			address: null,
			subject: input.subject,
			body: input.body,
		}),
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
		await saveCustomers(tx, created.id, input.customerIds);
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
		const had = await tx
			.select({ id: automationCustomer.customerId })
			.from(automationCustomer)
			.where(and(inTenant(automationCustomer), eq(automationCustomer.automationId, id)));
		const after = await columns(tx, input);
		await saveCustomers(tx, id, input.customerIds);
		await tx
			.update(automation)
			.set({ ...after, revision: before.revision + 1 })
			.where(idInTenant(automation, id));
		await recordActivity(tx, {
			action: "updated",
			subject: subject({ id, name: input.name }),
			before: { ...before, customerIds: had.map((r) => r.id) },
			after: { ...after, customerIds: input.customerIds },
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
