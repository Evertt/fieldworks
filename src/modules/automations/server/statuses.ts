/**
 * The tenant's own statuses, which managers keep on the settings page: adding, changing, their
 * order and deleting, each logged. Names are unique within the tenant, whatever their case; one
 * that orders got or an automation uses can't be deleted, only switched off.
 */
import { asc, eq, and, or } from "drizzle-orm";

import type { MoveDirection } from "#lib/schema.ts";
import { recordActivity, type Subject } from "#lib/server/activity/index.ts";
import { currentTenant, idInTenant, inTenant } from "#lib/server/auth/index.ts";
import { db, type Runner, type Transaction } from "#lib/server/db/index.ts";
import {
	defineRemoval,
	nameTaken,
	nextPosition,
	orNotFound,
	reorder,
} from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";

import type { StatusInput } from "../settings/schemas.ts";
import { automation, orderProgress, progressStatus } from "./schema.ts";

const subject = (status: { id: number; name: string }): Subject & { id: number } => ({
	type: "progress_status",
	id: status.id,
	label: status.name,
});

/** The tenant's statuses in their order. */
export const statuses = () =>
	db
		.select({
			id: progressStatus.id,
			name: progressStatus.name,
			tone: progressStatus.tone,
			active: progressStatus.active,
			engineers: progressStatus.engineers,
			customers: progressStatus.customers,
		})
		.from(progressStatus)
		.where(inTenant(progressStatus))
		.orderBy(asc(progressStatus.position), asc(progressStatus.id));

/** The tenant's status `id`, or a 404. */
export const findStatus = async (tx: Runner, id: number) =>
	orNotFound(
		await tx.select().from(progressStatus).where(idInTenant(progressStatus, id)),
		m.automations_status_not_found(),
	);

async function refuseTakenName(tx: Transaction, name: string, except?: number) {
	const taken = await nameTaken(tx, progressStatus, name, { except });
	if (taken) {
		throw new Refused({
			path: ["name"],
			message: m.automations_status_name_taken({ name: taken.name }),
		});
	}
}

/** Adds a status to the tenant's, last in their order. */
export function createStatus(input: StatusInput) {
	const { organizationId } = currentTenant();
	return db.transaction(async (tx) => {
		await refuseTakenName(tx, input.name);
		const [created] = await tx
			.insert(progressStatus)
			.values({ ...input, organizationId, position: await nextPosition(tx, progressStatus) })
			.returning({ id: progressStatus.id });
		await recordActivity(tx, {
			action: "created",
			subject: subject({ id: created.id, name: input.name }),
		});
		return created.id;
	});
}

/** Changes the tenant's status `id`. */
export function updateStatus(id: number, input: StatusInput) {
	return db.transaction(async (tx) => {
		const before = await findStatus(tx, id);
		await refuseTakenName(tx, input.name, id);
		await tx.update(progressStatus).set(input).where(idInTenant(progressStatus, id));
		await recordActivity(tx, {
			action: "updated",
			subject: subject({ id, name: input.name }),
			before,
			after: input,
		});
	});
}

/** Moves the tenant's status `id` one place up or down their order. */
export function moveStatus(id: number, direction: MoveDirection) {
	return db.transaction(async (tx) => {
		await findStatus(tx, id);
		for (const row of await reorder(tx, progressStatus, id, direction)) {
			await recordActivity(tx, {
				action: "updated",
				subject: subject(await findStatus(tx, row.id)),
				before: { position: row.from },
				after: { position: row.to },
			});
		}
	});
}

/** Deletes the tenant's status `id`; refuses one that's used. */
export const removeStatus = defineRemoval({
	table: progressStatus,
	find: async (tx, id) => {
		const [found] = await tx
			.select({ id: progressStatus.id, name: progressStatus.name })
			.from(progressStatus)
			.where(idInTenant(progressStatus, id));
		return found;
	},
	notFound: m.automations_status_not_found,
	subject,
	blockers: async ({ id, name }, tx) => {
		const [given] = await tx
			.select({ id: orderProgress.id })
			.from(orderProgress)
			.where(and(inTenant(orderProgress), eq(orderProgress.statusId, id)))
			.limit(1);
		const [used] = await tx
			.select({ id: automation.id })
			.from(automation)
			.where(
				and(inTenant(automation), or(eq(automation.statusId, id), eq(automation.setStatusId, id))),
			)
			.limit(1);
		return given || used ? m.automations_status_in_use({ name }) : undefined;
	},
	referenced: () => m.automations_status_referenced(),
});
