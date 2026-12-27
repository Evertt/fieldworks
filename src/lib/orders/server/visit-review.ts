import { and, eq } from "drizzle-orm";
import * as v from "valibot";

import { siteAddressLine } from "#lib/customers/index.ts";
import { unitLine, unitTitle } from "#lib/equipment/index.ts";
import { formatDate, formatDateTime, formatMinutes, formatNumber, label } from "#lib/i18n/index.ts";
import { getLocale } from "#lib/paraglide/runtime.js";
import { email } from "#lib/schema.ts";
import {
	asWorker,
	currentTenant,
	engineerOrderNotFound,
	idInTenant,
	inTenant,
} from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { customer, orderApproval } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";

import type { WorkOrderPart } from "../extensions.ts";
import { payableMinutes, timeLines, travelLine } from "../time/time.ts";
import type { VisitCopy, VisitDocument } from "../visit-document.ts";
import type { StoredApproval } from "./approval.ts";
import { findEngineerOrder } from "./field.ts";
import { type SignedWork, transitionOrder } from "./lifecycle.ts";
import { signedMail } from "./signed-mail.ts";
import { previewWorkOrder } from "./work-order.ts";
import { readPrintedOrder, reviewOrder, signedWork } from "./work-record.ts";

type Facts = Awaited<ReturnType<typeof previewWorkOrder>>["public"];

interface Request {
	id: number;
	customerId: number;
	result: string;
	address?: string;
	recipients: string[];
}

interface Submission extends Request {
	operation: string;
	revision: string;
	signoff: SignedWork;
}

/** Record the exact public wording once. The same ordered sections drive the phone,
 * print view and PDF, with no live template or translation calls on a later read. */
function documentOf(facts: Facts, result: string): VisitDocument {
	const sections: WorkOrderPart[] = [
		{
			heading: facts.customer,
			detail: [facts.contact, facts.reference].filter(Boolean).join(" · "),
			lines: facts.sites.map((site) => ({ text: site.name, remark: siteAddressLine(site) })),
		},
		{
			heading: m.orders_field_description(),
			detail: label("orderType", facts.type),
			lines: [{ text: facts.description }],
		},
	];
	if (result) sections.push({ heading: m.portal_visit_heading(), lines: [{ text: result }] });
	if (facts.units.length)
		sections.push({
			heading: m.common_count_units({ count: facts.units.length }),
			lines: facts.units.map((unit) => ({
				text: unitTitle(unit),
				remark: unitLine(unit, {
					site: facts.sites.find((site) => site.id === unit.siteId)?.name,
					location: unit.location,
				}),
			})),
		});
	sections.push(...facts.parts);
	if (facts.remarks)
		sections.push({ heading: m.orders_customer_remarks(), lines: [{ text: facts.remarks }] });
	sections.push({
		heading: m.orders_time_title(),
		detail: [facts.engineer, ...facts.colleagues].filter(Boolean).join(" · "),
		lines: [
			...facts.time.map((entry) => ({
				text: formatDate(entry.day) + " · " + entry.worker,
				value: formatMinutes(payableMinutes(entry)),
				remark: [
					...timeLines({
						...entry,
						travelToMinutes: 0,
						travelBackMinutes: 0,
						distanceTo: 0,
						distanceBack: 0,
					}),
					...[
						[m.portal_visit_outbound(), travelLine(entry.travelToMinutes, entry.distanceTo)],
						[m.portal_visit_return(), travelLine(entry.travelBackMinutes, entry.distanceBack)],
					]
						.filter(([, value]) => value)
						.map(([name, value]) => name + " · " + value),
				].join("\n"),
			})),
			{ text: m.orders_time_total(), value: formatMinutes(facts.minutes) },
		],
	});
	sections.push({
		heading: m.orders_photos(),
		lines: facts.photos.length
			? facts.photos.map((photo, index) => ({
					text: m.orders_photo_alt({ number: formatNumber(index + 1) }),
					value: formatDateTime(photo.addedAt),
					remark: photo.addedBy,
				}))
			: [{ text: m.portal_visit_empty() }],
	});
	return {
		format: 1,
		language: getLocale(),
		organization: facts.organization,
		number: facts.number,
		customer: facts.customer,
		title: m.portal_visit_title(),
		sections,
		scope: m.portal_visit_scope(),
		photos: facts.photos.map((photo) => photo.id),
		signatures: m.orders_pdf_signatures(),
		engineer: m.orders_engineer(),
		client: m.orders_customer(),
	};
}

/** The inputs below are explicit projections in deterministic order, never a row version. */
async function fingerprint(input: unknown) {
	const bytes = new TextEncoder().encode(JSON.stringify(input));
	return Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString("hex");
}

async function review(tx: Transaction, input: Request, after = false) {
	const { id, result, customerId, address, recipients } = input;
	const printed = after
		? await readPrintedOrder({ id }, { audience: "engineer" }, tx)
		: await reviewOrder(id, tx);
	if (!printed) engineerOrderNotFound({ id });
	if (printed.job.customerId !== customerId) throw new Refused(m.portal_visit_changed());
	const { organizationId, user } = currentTenant();
	const { engineerId, workerName } = await asWorker();
	const { public: facts, blockers, labour } = await previewWorkOrder(printed, tx);
	const document = documentOf(facts, result);
	const to = new Set(recipients);
	if (address !== undefined) {
		const contact = await tx.query.customer.findFirst({
			columns: { email: true },
			where: idInTenant(customer, customerId),
		});
		const parsed = v.safeParse(email(), contact?.email);
		if (!parsed.success || parsed.output !== address)
			throw new Refused(m.portal_visit_check_address());
		to.add(address);
	}
	const destinations = [...to];
	const revision = await fingerprint([
		organizationId,
		user.id,
		engineerId,
		workerName,
		id,
		customerId,
		facts,
		document,
		destinations,
	]);
	return {
		document,
		revision,
		engineerName: workerName,
		destinations,
		labour,
		blockers: blockers.filter((b) => b.section !== "result" || !result),
		siteIds: facts.sites.map((site) => site.id),
		unitIds: facts.units.map((unit) => unit.id),
	};
}

export const prepareApproval = (input: Request) =>
	db.transaction(async (tx) => {
		await findEngineerOrder(tx, { id: input.id }, "work");
		return review(tx, input);
	});

/** Re-authorize even an identical retry. Never send a second work order, and
 * never claim to know the outcome of an earlier external delivery. */
export async function approveWork(input: Submission) {
	const { id, customerId, operation, revision, signoff } = input;
	const { organizationId, user } = currentTenant();
	const intent = await fingerprint(input);
	const receipt = await db.transaction(async (tx) => {
		const found = await findEngineerOrder(tx, { id });
		const prior = await tx.query.orderApproval.findFirst({
			where: and(inTenant(orderApproval), eq(orderApproval.operation, operation)),
		});
		if (prior) {
			if (
				prior.actor !== user.id ||
				prior.orderId !== id ||
				prior.intent !== intent ||
				found.customerId !== customerId
			)
				throw new Refused(m.portal_visit_conflict());
			return {
				number: found.number,
				acceptedAt: prior.acceptedAt,
				replayed: true,
				delivery: undefined,
			};
		}
		if (found.status !== "in_progress") throw new Refused(m.portal_visit_changed());
		const checked = await review(tx, input);
		if (checked.revision !== revision) throw new Refused(m.portal_visit_changed());
		if (checked.blockers.length) throw new Refused(...checked.blockers.map((b) => b.message));
		const finished = await transitionOrder(tx, { id, verb: "complete", signoff });
		const final = await review(tx, input, true);
		const marks = await signedWork(tx, id);
		if (final.revision !== revision || !marks || marks.engineerName !== checked.engineerName)
			throw new Refused(m.portal_visit_changed());
		const acceptedAt = marks.signedAt;
		const copy: VisitCopy = {
			document: checked.document,
			accepted: m.portal_visit_approved_at({ date: formatDateTime(acceptedAt) }),
			engineerName: checked.engineerName,
			engineerSignature: signoff.engineerSignature,
			signerName: signoff.signerName,
			signature: signoff.signature,
			unsignedReason: signoff.unsignedReason ?? null,
		};
		const stored: StoredApproval = {
			copy,
			customerId,
			siteIds: checked.siteIds,
			unitIds: checked.unitIds,
		};
		await tx.insert(orderApproval).values({
			organizationId,
			orderId: id,
			actor: user.id,
			operation,
			revision,
			intent,
			signed: !!signoff.signature,
			document: JSON.stringify(stored),
			acceptedAt,
		});
		// The receipt belongs to the same activity as the transition. Attachment
		// rendering and mail are deferred until after this transaction commits.
		const delivery = checked.destinations.length
			? await signedMail(tx, {
					id,
					customerId,
					mailCustomer: false,
					recipients: checked.destinations,
				})
			: undefined;
		return { number: finished.number, acceptedAt, replayed: false, delivery };
	});
	return {
		number: receipt.number,
		acceptedAt: receipt.acceptedAt,
		replayed: receipt.replayed,
		delivered: receipt.replayed ? null : (receipt.delivery?.() ?? true),
	};
}
