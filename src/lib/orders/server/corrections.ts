import { and, desc, eq } from "drizzle-orm";

import { orderSubject } from "#lib/activity/index.ts";
import { currentDay } from "#lib/dates.ts";
import { formatDateTime, formatMinutes } from "#lib/i18n/index.ts";
import type { Locale } from "#lib/paraglide/runtime.js";
import { viewer } from "#lib/server/access/viewer.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { currentTenant, idInTenant, inTenant } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import {
	order,
	orderApproval,
	orderCorrection,
	orderSignoff,
	orderTime,
} from "#lib/server/db/schema.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";

import { hoursOf, labourBasis, recordsLabour } from "../time/time.ts";
import type { VisitDocument } from "../visit-document.ts";
import { copyFor, fingerprint, reviewedSigning, type StoredApproval } from "./approval.ts";
import { orderHoursChanged, refusedWhole } from "./hooks.ts";
import { readPrintedOrder } from "./work-record.ts";

interface Edit {
	number: string;
	base: string;
	previous: string | null;
	reason: string;
	result: string;
	minutes: number;
}

interface Proposal {
	tracked: boolean;
	author: string;
	reason: string;
	result: string;
	minutes: number;
	document: VisitDocument;
	siteIds: number[];
	unitIds: number[];
	customerId: number;
	basis: string;
}

const forOrder = (id: number) => and(inTenant(orderCorrection), eq(orderCorrection.orderId, id));

function changed(): never {
	throw new Refused(m.portal_correction_changed());
}

/** Resolve the same print scope on every read, change and retry. A previous version
 * never inherits access from a newer one. */
async function versions(tx: Transaction, number: string) {
	const reader = await viewer();
	const { job, record, photos } = orNotFound(
		await readPrintedOrder({ number }, reader, tx),
		m.orders_not_found({ number }),
	);
	const rows = await tx.query.orderApproval.findMany({
		where: and(inTenant(orderApproval), eq(orderApproval.orderId, job.id)),
		orderBy: desc(orderApproval.id),
		columns: { document: true, revision: true, signed: true },
	});
	const [head, ...older] = rows;
	if (!head?.signed) return null;
	const stored = JSON.parse(head.document) as StoredApproval;
	const copy = copyFor(stored, job, reader, record.units);
	if (copy === "restricted") return null;
	const history = older.flatMap((row) => {
		const previous = copyFor(JSON.parse(row.document) as StoredApproval, job, reader, record.units);
		return previous === "restricted" ? [] : [previous];
	});
	const pending = await tx.query.orderCorrection.findFirst({ where: forOrder(job.id) });
	const proposal = pending ? (JSON.parse(pending.proposal) as Proposal) : null;
	const { organizationId, user } = currentTenant();
	// Customer work records deliberately omit individual time entries. Compare the
	// same billable total across audiences. The office freezes how it was recorded.
	const labour = labourBasis(job.laborHours, record.time);
	const basis = await fingerprint([
		organizationId,
		job.id,
		job.customerId,
		head.revision,
		job.laborHours,
		photos.map((p) => p.id),
		record.units.map((u) => u.id),
	]);
	const token = pending
		? await fingerprint([
				basis,
				pending.revision,
				pending.proposal,
				reader.audience,
				user.id,
				user.name,
			])
		: null;
	const { document } = copy;
	const locale = document.language as Locale;
	// Early pilot copies only kept the rendered sections, in format 1 order.
	const result =
		stored.result ??
		(document.sections[2]?.heading === m.portal_visit_heading({}, { locale })
			? document.sections[2].lines[0]?.text
			: "") ??
		"";
	const matches =
		stored.minutes !== undefined
			? stored.minutes === labour.minutes
			: document.sections.at(-2)?.lines.at(-1)?.value === formatMinutes(labour.minutes, locale);
	return {
		job,
		reader,
		stored,
		history,
		copy,
		pending,
		proposal,
		token,
		basis,
		base: head.revision,
		locale,
		minutes: labour.minutes,
		tracked:
			reader.audience === "customer" ? proposal?.tracked === true : record.time.some(recordsLabour),
		visibleUnits: record.units,
		result,
		editable: reviewedSigning() && job.status === "completed" && matches,
	};
}
type Versions = NonNullable<Awaited<ReturnType<typeof versions>>>;

export async function visitVersions(number: string) {
	return db.transaction(async (tx) => {
		const state = await versions(tx, number);
		if (!state) return null;
		const { reader, pending, proposal, history, editable, minutes, result, base, token, basis } =
			state;
		const office = reader.audience === "office";
		if (!pending && !history.length && (!office || !editable)) return null;
		return {
			history,
			base,
			editor: office && editable ? { minutes, result } : null,
			pending:
				pending && proposal
					? {
							number,
							revision: pending.revision,
							document: proposal.document,
							token: editable && proposal.basis === basis && pending.base === base ? token : null,
							signer: reader.audience === "customer" ? currentTenant().user.name : null,
							edit: office
								? { minutes: proposal.minutes, result: proposal.result, reason: proposal.reason }
								: null,
						}
					: null,
		};
	});
}

/** Amend only the changed facts in the frozen document. Keep names, translations,
 * evidence and module content exactly as they appeared at the first signature. */
function amend(state: Versions, input: Edit, author: string) {
	const { locale, result, minutes } = state;
	const options = { locale };
	const document = structuredClone(state.copy.document);
	const lines = [];
	if (input.minutes !== minutes) {
		const time = document.sections.at(-2);
		const total = time?.lines.at(-1);
		if (!time || !total) changed();
		const value = formatMinutes(input.minutes, locale);
		lines.push({ text: total.text, value: total.value + " → " + value });
		total.value = value;
		if (state.tracked)
			time.lines.splice(-1, 0, {
				text: m.portal_correction_by({ author }, options),
				value: formatMinutes(input.minutes - minutes, locale),
			});
	}
	if (input.result !== result) {
		if (!input.result) throw new Refused(m.portal_review_missing_result());
		const heading = m.portal_visit_heading({}, options);
		lines.push({
			text: heading,
			remark:
				m.portal_correction_was({ value: result || m.portal_visit_empty({}, options) }, options) +
				"\n" +
				m.portal_correction_now({ value: input.result }, options),
		});
		document.sections.splice(2, result ? 1 : 0, { heading, lines: [{ text: input.result }] });
	}
	if (!lines.length) throw new Refused(m.portal_correction_same());
	document.amendment = {
		heading: m.portal_correction_by({ author }, options),
		detail: input.reason,
		lines,
	};
	return document;
}

export async function requestCorrection(input: Edit) {
	const { organizationId, user } = currentTenant();
	await db.transaction(async (tx) => {
		const state = await versions(tx, input.number);
		if (
			!state?.editable ||
			state.reader.audience !== "office" ||
			input.base !== state.base ||
			(state.pending?.revision ?? null) !== input.previous
		)
			changed();
		const { job, stored, base, basis } = state;
		const document = amend(state, input, user.name);
		const proposal: Proposal = {
			tracked: state.tracked,
			basis,
			document,
			author: user.name,
			reason: input.reason,
			result: input.result,
			minutes: input.minutes,
			customerId: job.customerId,
			siteIds: stored.siteIds,
			unitIds: stored.unitIds,
		};
		const revision = await fingerprint([proposal, user.id, crypto.randomUUID()]);
		if (state.pending) await tx.delete(orderCorrection).where(forOrder(job.id));
		await tx.insert(orderCorrection).values({
			orderId: job.id,
			organizationId,
			base,
			revision,
			actor: user.id,
			proposal: JSON.stringify(proposal),
			requestedAt: Temporal.Now.instant(),
		});
		await recordActivity(tx, {
			action: "signature_requested",
			subject: orderSubject(job),
			note: input.reason,
		});
	});
}

/** Also available if the pilot is stopped with a request still open. */
export async function withdrawCorrection(input: { number: string; revision: string }) {
	await db.transaction(async (tx) => {
		const state = await versions(tx, input.number);
		if (!state || state.reader.audience !== "office" || state.pending?.revision !== input.revision)
			changed();
		await tx.delete(orderCorrection).where(forOrder(state.job.id));
		await recordActivity(tx, { action: "correction_withdrawn", subject: orderSubject(state.job) });
	});
}

interface Acceptance {
	number: string;
	revision: string;
	token: string;
	operation: string;
	signature: string;
	signerName?: string;
}

/** Never replay completion or stock hooks. The customer mark, billable total,
 * active sign-off, new version and activity all commit together. */
export async function acceptCorrection(input: Acceptance) {
	const { organizationId, user } = currentTenant();
	const { number, operation, revision, signature } = input;
	return db.transaction(async (tx) => {
		const state = await versions(tx, number);
		if (!state || !reviewedSigning()) changed();
		const { reader, job, base, proposal, pending, token, minutes, tracked, locale, stored } = state;
		const channel = reader.audience;
		if (channel !== "customer" && channel !== "engineer") changed();
		const signerName = channel === "customer" ? user.name : input.signerName;
		if (!signerName?.trim()) changed();
		const intent = await fingerprint([channel, signerName, input]);
		const prior = await tx.query.orderApproval.findFirst({
			where: and(inTenant(orderApproval), eq(orderApproval.operation, operation)),
		});
		if (prior) {
			if (
				prior.actor !== user.id ||
				prior.orderId !== job.id ||
				prior.intent !== intent ||
				copyFor(JSON.parse(prior.document) as StoredApproval, job, reader, state.visibleUnits) ===
					"restricted"
			)
				throw new Refused(m.portal_visit_conflict());
			return { number, replayed: true };
		}
		if (
			!state.editable ||
			!pending ||
			!proposal ||
			pending.base !== base ||
			pending.revision !== revision ||
			token !== input.token ||
			proposal.basis !== state.basis
		)
			changed();
		const orderId = job.id;
		const hours = proposal.minutes === minutes ? job.laborHours : hoursOf(proposal.minutes);
		if (proposal.minutes !== minutes) {
			if (tracked)
				await tx.insert(orderTime).values({
					organizationId,
					orderId,
					day: currentDay(),
					workerName: proposal.author,
					correctionMinutes: proposal.minutes - minutes,
					correctedBy: pending.actor,
				});
			await tx.update(order).set({ laborHours: hours }).where(idInTenant(order, orderId));
			await orderHoursChanged({ tx, orderId, hours }).catch(refusedWhole);
		}
		const acceptedAt = Temporal.Now.instant();
		const marks = {
			signerName,
			signature,
			engineerName: null,
			engineerSignature: null,
			unsignedReason: null,
		};
		const next: StoredApproval = {
			...stored,
			result: proposal.result,
			minutes: proposal.minutes,
			correction: { base, authorId: pending.actor, channel },
			copy: {
				document: proposal.document,
				accepted: m.portal_visit_approved_at(
					{ date: formatDateTime(acceptedAt, locale) },
					{ locale },
				),
				...marks,
			},
		};
		await tx
			.update(orderSignoff)
			.set({ ...marks, userId: user.id, signedAt: acceptedAt })
			.where(and(inTenant(orderSignoff), eq(orderSignoff.orderId, orderId)));
		await tx.insert(orderApproval).values({
			organizationId,
			orderId,
			operation,
			actor: user.id,
			intent,
			revision,
			signed: true,
			document: JSON.stringify(next),
			acceptedAt,
		});
		await tx.delete(orderCorrection).where(forOrder(orderId));
		await recordActivity(tx, {
			action: "correction_signed",
			subject: orderSubject(job),
			before: { laborHours: job.laborHours },
			after: { laborHours: hours },
			note: proposal.reason,
		});
		return { number, replayed: false };
	});
}
