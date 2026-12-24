import { and, eq, isNull, isNotNull, or, gte, lte } from "drizzle-orm";
import * as v from "valibot";

import { currentDay } from "#lib/dates.ts";
import { formatDate } from "#lib/i18n/index.ts";
import {
	date,
	optionalDate,
	optionalId,
	optionalTime,
	id,
	omittableText,
	wholeIn,
	text,
	textMax,
	hiddenInt,
	yearBounds,
} from "#lib/schema.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import {
	asWorker,
	currentTenant,
	engineersOwn,
	idInTenant,
	inTenant,
	tenantJoin,
} from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { engineer } from "#lib/server/db/schema.ts";
import { deleteAndLog, orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";

import { compare, duration, weekdays, defaults } from "../model.ts";
import {
	workforceAbsence as away,
	workforceTime as time,
	workforceOption as option,
	workforceContract as contract,
} from "./schema.ts";
const flag = () => v.optional(v.boolean(), false);
const optional = () => v.optional(optionalId(), "");
const bounded = (max: number) => v.optional(wholeIn({ max }), 0);
const missing = m.common_error_not_found;
const tenant = () => currentTenant().organizationId;
const activeOption = async (
	tx: Transaction,
	id: number,
	leave: boolean,
	previous?: number | null,
) => {
	const row = orNotFound(
		await tx.query.workforceOption.findFirst({
			where: and(idInTenant(option, id), eq(option.leave, leave)),
		}),
		missing(),
	);
	if (!row.active && previous !== id) throw new Refused(m.workforce_archived());
	return row;
};
export const optionSchema = v.object({
	id: optional(),
	name: v.pipe(text(), textMax(90)),
	kind: v.picklist(["leave", "project"]),
	paid: flag(),
	approval: flag(),
	archived: flag(),
});
export const saveOption = (input: v.InferOutput<typeof optionSchema>) =>
	db.transaction(async (tx) => {
		const leave = input.kind === "leave";
		const values = {
			name: input.name,
			leave,
			paid: leave && input.paid,
			approval: leave && input.approval,
			active: !input.archived,
		};
		const before = input.id ? await activeOption(tx, input.id, leave, input.id) : undefined;
		const [row] = before
			? await tx.update(option).set(values).where(idInTenant(option, before.id)).returning()
			: await tx
					.insert(option)
					.values({ ...values, organizationId: tenant() })
					.returning();
		await recordActivity(tx, {
			action: before ? "updated" : "created",
			subject: { type: "workforce_option", id: row.id, label: row.name },
			before,
			after: values,
		});
	});
export const contractSchema = v.object({
	engineerId: id(),
	year: hiddenInt(yearBounds),
	weekly: wholeIn({ min: 1, max: 168 }),
	allowance: wholeIn({ max: 8784 }),
});
export const saveContract = (input: v.InferOutput<typeof contractSchema>) =>
	db.transaction(async (tx) => {
		const { engineerId, year } = input;
		const worker = orNotFound(
			await tx.query.engineer.findFirst({ where: idInTenant(engineer, engineerId) }),
			missing(),
		);
		const before = await tx.query.workforceContract.findFirst({
			where: and(inTenant(contract), eq(contract.engineerId, engineerId), eq(contract.year, year)),
		});
		const values = { engineerId, year, weekly: input.weekly * 60, allowance: input.allowance * 60 };
		const [row] = before
			? await tx.update(contract).set(values).where(idInTenant(contract, before.id)).returning()
			: await tx
					.insert(contract)
					.values({ ...values, organizationId: tenant() })
					.returning();
		await recordActivity(tx, {
			action: before ? "updated" : "created",
			subject: { type: "workforce_contract", id: row.id, label: worker.name + " · " + year },
			before,
			after: values,
		});
	});
export const timeSchema = v.object({
	id: optional(),
	revision: v.optional(hiddenInt()),
	day: date(),
	projectId: optional(),
	start: v.optional(optionalTime(), ""),
	end: v.optional(optionalTime(), ""),
	minutes: bounded(960),
	travel: bounded(1440),
	distance: bounded(5000),
	description: omittableText(500),
});
async function ownEntry(tx: Transaction, id: number, revision?: number) {
	const row = orNotFound(
		await tx.query.workforceTime.findFirst({
			where: and(idInTenant(time, id), await engineersOwn(time.engineerId)),
		}),
		missing(),
	);
	if (row.revision !== revision) throw new Refused(m.common_save_changed());
	return row;
}
export const saveTime = ({ id, revision, ...input }: v.InferOutput<typeof timeSchema>) =>
	db.transaction(async (tx) => {
		const { engineerId, workerName } = await asWorker();
		const before = id ? await ownEntry(tx, id, revision) : undefined;
		if (input.projectId) await activeOption(tx, input.projectId, false, before?.projectId);
		const minutes = duration(input.start, input.end, input.minutes);
		if (!minutes || minutes + input.travel > 1440) throw new Refused(m.workforce_bad_time());
		const values = { ...input, minutes, engineerId, revision: (before?.revision ?? 0) + 1 };
		const [row] = before
			? await tx.update(time).set(values).where(idInTenant(time, before.id)).returning()
			: await tx
					.insert(time)
					.values({ ...values, organizationId: tenant() })
					.returning();
		await recordActivity(tx, {
			action: before ? "updated" : "created",
			subject: {
				type: "workforce_time",
				id: row.id,
				label: workerName + " · " + formatDate(input.day),
			},
			before,
			after: values,
			ignore: ["revision"],
		});
	});
export const removeTime = (id: number, revision: number) =>
	db.transaction(async (tx) => {
		const row = await ownEntry(tx, id, revision);
		await deleteAndLog(time, {
			tx,
			subject: {
				type: "workforce_time",
				id,
				label: (await asWorker()).workerName + " · " + formatDate(row.day),
			},
		});
	});
export const leaveSchema = v.object({
	typeId: id(),
	start: date(),
	end: v.optional(optionalDate(), ""),
	minutes: bounded(1440),
});
const subject = (row: typeof away.$inferSelect, name: string) => ({
	type: "workforce_absence" as const,
	id: row.id,
	label: name + " · " + formatDate(row.start),
});
export const request = (input: v.InferOutput<typeof leaveSchema> | null) =>
	db.transaction(async (tx) => {
		const { engineerId, workerName } = await asWorker();
		const type = input ? await activeOption(tx, input.typeId, true) : null;
		const start = input?.start ?? currentDay(),
			end = input ? (input.end ?? start) : null;
		const minutes = input?.minutes || null;
		if (end) {
			if (compare(start, end) > 0 || start.until(end).days > 366 || !weekdays(start, end))
				throw new Refused(m.workforce_bad_dates());
			const terms = await tx.query.workforceContract.findFirst({
				where: and(
					inTenant(contract),
					eq(contract.engineerId, engineerId),
					eq(contract.year, start.year),
				),
			});
			if (minutes && (!start.equals(end) || minutes > Math.round((terms ?? defaults).weekly / 5)))
				throw new Refused(m.workforce_partial_help());
		}
		const overlap = await tx.query.workforceAbsence.findFirst({
			where: and(
				inTenant(away),
				eq(away.engineerId, engineerId),
				end
					? and(
							lte(away.start, end),
							gte(away.end, start),
							isNotNull(away.typeId),
							or(eq(away.state, "pending"), eq(away.state, "approved")),
						)
					: isNull(away.end),
			),
		});
		if (overlap) throw new Refused(m.workforce_overlap());
		const [row] = await tx
			.insert(away)
			.values({
				organizationId: tenant(),
				engineerId,
				typeId: type?.id ?? null,
				start,
				end,
				minutes,
				paid: type?.paid ?? true,
				state: type?.approval ? "pending" : "approved",
			})
			.returning();
		await recordActivity(tx, {
			action: "created",
			subject: subject(row, workerName),
			parent: { type: "engineer", id: engineerId, label: workerName },
			note: type?.name ?? m.workforce_sick(),
		});
	});
export const decide = (
	id: number,
	action: "accepted" | "rejected" | "cancelled" | "completed",
	reason: string | null = null,
) =>
	db.transaction(async (tx) => {
		const office = action === "accepted" || action === "rejected";
		const [found] = await tx
			.select({ row: away, name: engineer.name })
			.from(away)
			.innerJoin(...tenantJoin(engineer, away.engineerId))
			.where(and(idInTenant(away, id), office ? undefined : await engineersOwn(away.engineerId)));
		const { row, name } = orNotFound(found, missing());
		if (action === "completed" ? row.typeId !== null || row.end !== null : row.state !== "pending")
			throw new Refused(m.common_save_changed());
		if (action === "rejected" && !reason) throw new Refused(m.workforce_reason_required());
		const patch =
			action === "completed"
				? { end: currentDay() }
				: {
						state:
							action === "accepted"
								? ("approved" as const)
								: action === "cancelled"
									? ("withdrawn" as const)
									: ("rejected" as const),
						reason,
					};
		await tx.update(away).set(patch).where(idInTenant(away, row.id));
		await recordActivity(tx, {
			action,
			subject: subject(row, name),
			parent: { type: "engineer", id: row.engineerId, label: name },
			note: reason ?? undefined,
		});
	});
