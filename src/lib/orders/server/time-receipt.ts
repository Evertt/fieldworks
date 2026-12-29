import { and, eq } from "drizzle-orm";

import { currentDay } from "#lib/dates.ts";
import {
	asWorker,
	currentTenant,
	engineerSelf,
	engineersAccount,
	inTenant,
} from "#lib/server/auth/index.ts";
import { db, type Runner } from "#lib/server/db/index.ts";
import { engineer, timeReceipt } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";

import { inSpan, memberSpan, type WorkerDays } from "../appointment.ts";
import { labourBasis, type TimeInput, type Visit } from "../time/time.ts";
import { fingerprintOf } from "./creation-receipt.ts";
import { myDaysOn } from "./crew.ts";
import { findEngineerOrder } from "./field.ts";
import { saveTimeIn, timeOf, visitOf } from "./time.ts";

interface Submission {
	clientKey: string;
	timeReview: string;
}

/** Use the exact facts returned to the phone. A second travel-only entry changes
 * these even when it leaves the labour basis untouched. */
export async function reviewTime(
	job: Awaited<ReturnType<typeof findEngineerOrder>>,
	visit: Visit,
	entries: readonly { id: number; version: number }[],
	days: WorkerDays | undefined,
) {
	if (job.status !== "in_progress") return;
	const today = currentDay();
	if (days) {
		const span = memberSpan(job, { days });
		if (!span || !inSpan(span, today)) return;
	}
	const { organizationId, user } = currentTenant();
	return fingerprintOf([
		organizationId,
		user.id,
		(await asWorker()).engineerId,
		job.id,
		job.customerId,
		today,
		visit.startedAt,
		visit.departedAt,
		entries.map(({ id, version }) => [id, version]),
	]);
}

/** A receipt remains evidence after completion or removal, but never grants access. */
async function receiptFor(runner: Runner, orderId: number, { clientKey, timeReview }: Submission) {
	const { organizationId, user } = currentTenant();
	const job = await findEngineerOrder(runner, { id: orderId });
	const worker = await runner.query.engineer.findFirst({
		columns: { id: true },
		where: and(await engineerSelf(), engineersAccount(user.id), eq(engineer.active, true)),
	});
	if (!worker) throw new Refused(m.common_save_changed());
	const visit = await fingerprintOf([worker.id, orderId, timeReview]);
	const receipt = await runner.query.timeReceipt.findFirst({
		where: and(inTenant(timeReceipt), eq(timeReceipt.clientKey, clientKey)),
	});
	if (receipt && (receipt.userId !== user.id || receipt.visit !== visit))
		throw new Refused(m.common_save_changed());
	return { job, receipt, scope: { organizationId, userId: user.id, clientKey, visit } };
}

export async function findTimeReceipt(input: Submission & { orderId: number }) {
	const { job, receipt } = await receiptFor(db, input.orderId, input);
	return { number: job.number, saved: !!receipt };
}

export async function registerAssistedTime(input: TimeInput, submission: Submission) {
	const fingerprint = await fingerprintOf(input);
	return db.transaction(async (tx) => {
		const { job, receipt, scope } = await receiptFor(tx, input.orderId, submission);
		if (receipt) {
			if (receipt.fingerprint !== fingerprint) throw new Refused(m.common_save_changed());
			return job.number;
		}
		if (input.entryId || input.engineerId || input.correctionMinutes)
			throw new Refused(m.common_save_changed());
		const visit = await visitOf({ id: job.id, completedAt: null }, tx);
		const entries = await timeOf([job.id], tx);
		const days = (await myDaysOn([job.id], tx)).get(job.id);
		if (
			!input.day.equals(currentDay()) ||
			input.laborBasis !== labourBasis(job.laborHours, entries).key ||
			submission.timeReview !== (await reviewTime(job, visit, entries, days))
		)
			throw new Refused({ path: ["timeReview"], message: m.common_save_changed() });
		const number = await saveTimeIn(tx, input);
		await tx.insert(timeReceipt).values({ ...scope, fingerprint });
		return number;
	});
}
