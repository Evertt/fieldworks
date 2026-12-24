import { and, eq } from "drizzle-orm";

import { getTimeZone } from "#lib/dates.ts";
import { isDoneOrder } from "#lib/models.ts";
import type { OrderSaving } from "#lib/orders/extensions.ts";
import { reviseRequest, signedWork } from "#lib/orders/server/index.ts";
import { inTenant } from "#lib/server/auth/index.ts";
import type { Transaction } from "#lib/server/db/index.ts";
import { orderRequest } from "#lib/server/db/schema.ts";
import { collect } from "#lib/server/extensions.ts";
import { Refused } from "#lib/server/refused.ts";

import { partsUsed } from "../api/extensions.ts";
import { beforeDispatch, closed, type Progress, type Result } from "../model.ts";
import { connected, opposite, type Share } from "./bridge.ts";
import { photosOf, queueCopies } from "./photos.ts";
import { briefOf, type Job, jobById, outstanding, sharesOf, update } from "./records.ts";

async function work(
	tx: Transaction,
	job: Job,
	photos: Awaited<ReturnType<typeof photosOf>>,
): Promise<Result> {
	const signed = await signedWork(tx, job.id);
	const parts = (await collect(partsUsed, { tx, orderId: job.id })).flat();
	return {
		parts,
		photoTypes: Object.fromEntries(photos.map((p) => [p.id, p.contentType])),
		hours: job.laborHours,
		photos: photos.map((photo) => photo.id),
		signoff: signed && { ...signed, signedAt: signed.signedAt.toString() },
	};
}
const fields = ["description", "priority", "day"] as const;

/** Progress goes back one hop. Never forward a local edit, engineer identity or internal note. */
async function report(tx: Transaction, row: Share, job: Job) {
	const brief = briefOf(job);
	const day = brief.day;
	const reason =
		job.status === "cancelled"
			? ((
					await tx.query.orderRequest.findFirst({
						where: and(inTenant(orderRequest), eq(orderRequest.orderId, job.id)),
					})
				)?.rejectionReason ?? null)
			: null;
	const status: Progress = reason
		? "rejected"
		: job.status === "invoiced"
			? "completed"
			: job.status;
	const conflicts = row.conflicts.filter((key) => brief[key] !== row.brief[key]);
	// Preserve the signed evidence while the office finalizes the hours.
	const snapshot = row.result;
	const photos =
		!snapshot && isDoneOrder(job.status) && row.selectedPhotos?.length
			? (await photosOf(tx, job.id)).filter((p) => row.selectedPhotos?.includes(p.id))
			: [];
	const result = !isDoneOrder(job.status)
		? null
		: !snapshot
			? await work(tx, job, photos)
			: snapshot.hours === job.laborHours
				? snapshot
				: { ...snapshot, hours: job.laborHours };
	if (
		status === row.status &&
		day === row.day &&
		conflicts.length === row.conflicts.length &&
		result === row.result
	)
		return;
	const patch = { status, day, reason, result, conflicts };
	await update(tx, row, patch);
	await opposite(tx, row, async (other) => {
		await update(tx, other, { ...patch, note: result ? row.note : null });
		queueCopies(other, photos);
	});
}

/** Three-way comparison against the last proposal, independently per field. */
async function revise(tx: Transaction, row: Share, job: Job): Promise<void> {
	const brief = briefOf(job);
	const changed = fields.filter((key) => brief[key] !== row.brief[key]);
	if (!changed.length || !(await connected(tx, row))) return;
	const patch = await opposite(tx, row, async (other, partner) => {
		const copy = await jobById(tx, other.orderId);
		const local = briefOf(copy);
		const conflicts = new Set(row.conflicts);
		const revision: Partial<Pick<Job, "description" | "priority" | "scheduledFor">> = {};
		for (const key of changed) {
			if (local[key] === brief[key]) {
				conflicts.delete(key);
				continue;
			}
			if (
				local[key] !== row.brief[key] ||
				!beforeDispatch(other.status) ||
				(key === "day" && !brief.day && copy.status === "scheduled")
			) {
				conflicts.add(key);
				continue;
			}
			conflicts.delete(key);
			if (key === "day") {
				// A date change keeps the local appointment time, including across daylight saving.
				const timeZone = getTimeZone();
				revision.scheduledFor = brief.day
					? Temporal.PlainDate.from(brief.day)
							.toZonedDateTime({
								timeZone,
								plainTime: copy.scheduledFor?.toZonedDateTimeISO(timeZone).toPlainTime() ?? "09:00",
							})
							.toInstant()
					: null;
			} else if (key === "priority") revision.priority = brief.priority;
			else revision.description = brief.description;
		}
		const patch = {
			brief,
			conflicts: [...conflicts],
			day: revision.scheduledFor === undefined ? local.day : brief.day,
		};
		await update(tx, other, patch);
		if (Object.keys(revision).length) {
			await reviseRequest(tx, copy.id, revision, partner.name);
			const revised = { ...copy, ...revision };
			for (const next of (await sharesOf(tx, copy.id)).filter(outstanding))
				if (next.status !== "completed") await revise(tx, next, revised);
		}
		return patch;
	});
	await update(tx, row, patch);
}

export async function sync({ tx, order, status, from, previousCustomerId }: OrderSaving) {
	if (from === null) return undefined;
	const rows = await sharesOf(tx, order.id);
	if (!rows.length) return undefined;
	if (!status) throw new Refused(m.partnerships_protected());
	const job = await jobById(tx, order.id);
	if (previousCustomerId !== undefined && previousCustomerId !== job.customerId)
		throw new Refused(m.partnerships_customer_fixed());
	for (const row of rows) {
		if (closed(row.status)) continue;
		if (row.incoming) {
			if (await connected(tx, row)) await report(tx, row, job);
		} else if (row.status !== "completed") await revise(tx, row, job);
	}
	return undefined;
}
