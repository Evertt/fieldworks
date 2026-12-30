import { and, eq } from "drizzle-orm";

import type { OrderPriority, OrderType } from "#lib/models.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import {
	asWorker,
	currentTenant,
	engineerOrder,
	engineerOrderNotFound,
	idInTenant,
	inTenant,
	sameTenant,
} from "#lib/server/auth/index.ts";
import { db, type Runner, type Transaction } from "#lib/server/db/index.ts";
import {
	equipment,
	order,
	orderRequest,
	orderSite,
	orderTypeSetting,
} from "#lib/server/db/schema.ts";
import { collect } from "#lib/server/extensions.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";

import { appointment } from "../appointment.ts";
import { followUpFinding, followUpParts } from "../extensions.ts";
import { requestOrder } from "./acceptance.ts";
import {
	AlreadyCreated,
	beginCreation,
	creationIntent,
	creationOwner,
} from "./creation-receipt.ts";
import { createOrders, type OrderDraft } from "./creation.ts";
import { hoursBenchmark } from "./hours-benchmark.ts";
import { pointsForPhotos } from "./photo-context.ts";
import { photosOf } from "./photos.ts";
import { requiredOrderTypes } from "./types.ts";
import { unitIdsOf } from "./units.ts";

interface Source {
	id: number;
	kind: "unit" | "order";
	sourceOrderId?: number;
	pointId?: number;
}

type Evidence = NonNullable<typeof orderRequest.$inferInsert.followUp>;

async function visit(runner: Runner, id: number) {
	const [job] = await runner
		.select({
			id: order.id,
			number: order.number,
			customerId: order.customerId,
			siteId: orderSite.siteId,
		})
		.from(order)
		.leftJoin(orderSite, and(eq(orderSite.orderId, order.id), sameTenant(orderSite, order)))
		.where(await engineerOrder({ id }));
	if (!job) engineerOrderNotFound({ id });
	return { ...job, units: (await unitIdsOf([id], runner)).get(id) ?? [] };
}

async function source(runner: Runner, { kind, id, sourceOrderId, pointId }: Source) {
	if (kind === "order" && (sourceOrderId || pointId)) throw new Refused(m.common_save_changed());
	const jobId = kind === "order" ? id : sourceOrderId;
	const job = jobId ? await visit(runner, jobId) : undefined;
	const visitRef = job && { id: job.id, number: job.number };
	if (kind === "order" && job) {
		const { customerId, siteId, units } = job;
		return { draft: { customerId, siteId, units }, visitRef, visitUnits: units };
	}
	const unit = orNotFound(
		await runner
			.select({
				customerId: equipment.customerId,
				siteId: equipment.siteId,
				serial: equipment.serialNumber,
			})
			.from(equipment)
			.where(and(idInTenant(equipment, id), await visibleOrNone("equipment"))),
		m.orders_unknown_customer(),
	);
	if (job && (!job.units.includes(id) || job.customerId !== unit.customerId))
		throw new Refused(m.common_save_changed());
	const [finding] =
		pointId && job
			? await collect(followUpFinding, { runner, orderId: job.id, unitId: id, pointId })
			: [];
	if (pointId && !finding) throw new Refused(m.common_save_changed());
	return {
		draft: { customerId: unit.customerId, siteId: unit.siteId, units: [id] },
		visitRef,
		visitUnits: job?.units,
		unit: { id, serial: unit.serial },
		finding,
	};
}

type AuthorizedSource = Awaited<ReturnType<typeof source>>;

/** An unassigned photo is unambiguous only when the visit covers a single unit. */
function fitsFollowUp(
	photoUnitId: number | undefined,
	unitId: number | undefined,
	visitUnits: number[] = [],
) {
	return (
		!unitId ||
		(visitUnits.includes(unitId) &&
			(photoUnitId === unitId || (!photoUnitId && visitUnits.length === 1)))
	);
}

/** The requests with the photos that still belong to them: one can be removed from its order, or
 * assigned to another unit, after the request was made. */
export async function withCurrentPhotos<T extends { followUp: Evidence | null }>(requests: T[]) {
	const sources = requests.flatMap(({ followUp }) =>
		followUp?.source && followUp.photoIds.length ? [followUp.source.id] : [],
	);
	const [photos, units] = await Promise.all([
		photosOf([...new Set(sources)], { gallery: true }),
		unitIdsOf(sources),
	]);
	return requests.map((request) => {
		const { followUp } = request;
		if (!followUp?.source || !followUp.photoIds.length) return request;
		const { source, unit } = followUp;
		const current = new Set(
			(photos.get(source.id) ?? [])
				.filter((photo) => fitsFollowUp(photo.unitId, unit?.id, units.get(source.id)))
				.map(({ id }) => id),
		);
		const photoIds = followUp.photoIds.filter((id) => current.has(id));
		return { ...request, followUp: { ...followUp, photoIds } };
	});
}

async function evidencePhotos(
	runner: Runner,
	{ visitRef, unit, visitUnits }: AuthorizedSource,
	pointId?: number,
) {
	if (!visitRef) return [];
	const [photos, points] = await Promise.all([
		photosOf([visitRef.id], { gallery: true, runner }),
		pointId ? pointsForPhotos(visitRef.id, runner) : [],
	]);
	const linked = new Set(points.find((point) => point.id === pointId)?.photoIds);
	return (photos.get(visitRef.id) ?? [])
		.filter((photo) => fitsFollowUp(photo.unitId, unit?.id, visitUnits))
		.map(({ id }) => ({ id, linked: linked.has(id) }))
		.sort((a, b) => Number(b.linked) - Number(a.linked));
}

async function parts(runner: Runner, { unit, finding }: AuthorizedSource) {
	if (!unit) return [];
	return (
		await collect(followUpParts, {
			runner,
			unitId: unit.id,
			templateItemId: finding?.templateItemId,
		})
	).flat();
}

async function repairEstimate({ visitRef, unit }: AuthorizedSource) {
	if (!unit) return null;
	const { expected, sample } = await hoursBenchmark({
		id: visitRef?.id,
		type: "repair",
		unitId: unit.id,
	});
	if (!expected || expected > 24) return null;
	return { minutes: Math.round(expected * 60), sample };
}

/** Only a clear, affirmative report of the current impact. A failed check or the name of
 * a safety part alone says nothing about whether it is safe to operate. */
function reportedImpact(remark?: string | null): OrderPriority | undefined {
	const report = remark
		?.trim()
		.toLowerCase()
		.replaceAll("’", "'")
		.replace(/[.!]+$/, "");
	if (!report) return;
	if (
		[
			"unsafe",
			"unsafe to use",
			"safety hazard",
			"emergency stop failed",
			"onveilig",
			"onveilig om te gebruiken",
			"niet veilig te gebruiken",
			"noodstop werkt niet",
		].includes(report)
	)
		return "urgent";
	if (
		[
			"door won't open",
			"door won't close",
			"door does not open",
			"door does not close",
			"out of service",
			"deur gaat niet open",
			"deur gaat niet dicht",
			"buiten gebruik",
		].includes(report)
	)
		return "high";
}

export async function followUpOptions(input: Source) {
	const from = await source(db, input);
	const [photos, materials, estimate] = await Promise.all([
		evidencePhotos(db, from, input.pointId),
		parts(db, from),
		repairEstimate(from),
	]);
	return { photos, materials, estimate, priority: reportedImpact(from.finding?.remark) };
}

interface Submission extends Source {
	estimatedMinutes?: number;
	priority?: OrderPriority | "";
	type: OrderType;
	description: string;
	day?: Temporal.PlainDate;
	time?: string;
	clientKey?: string;
	customerId?: number;
	siteId?: number;
	photoIds?: number[];
	materialIds?: number[];
}

function selected<T extends { id: number }>(
	choices: T[],
	ids: number[],
	field: "photoIds" | "materialIds",
) {
	const picked = choices.filter((choice) => ids.includes(choice.id));
	if (picked.length !== ids.length)
		throw new Refused({ path: [field], message: m.common_save_changed() });
	return picked;
}

async function save(tx: Transaction, input: Submission) {
	const { type, description, day, time, pointId, photoIds = [], materialIds = [] } = input;
	const from = await source(tx, input);
	if (
		(input.customerId && input.customerId !== from.draft.customerId) ||
		(input.siteId && input.siteId !== from.draft.siteId)
	)
		throw new Refused(m.common_save_changed());
	const draft = {
		...from.draft,
		type,
		description,
		...(input.priority && { priority: input.priority }),
	};
	const followUp: Evidence = {
		source: from.visitRef,
		estimatedMinutes: input.estimatedMinutes ?? undefined,
		unit: from.unit,
		finding:
			pointId && from.finding
				? { id: pointId, text: from.finding.text, remark: from.finding.remark }
				: undefined,
		photoIds: photoIds.length
			? selected(await evidencePhotos(tx, from, pointId), photoIds, "photoIds").map(({ id }) => id)
			: [],
		parts: materialIds.length ? selected(await parts(tx, from), materialIds, "materialIds") : [],
	};
	const [policy] = await tx
		.select()
		.from(orderTypeSetting)
		.where(and(inTenant(orderTypeSetting), eq(orderTypeSetting.type, type)));
	if (policy?.hidden && !requiredOrderTypes(currentTenant().modules).has(type))
		throw new Refused(m.orders_type_hidden_refused());
	if (!day && !time) return requestOrder(tx, { ...draft, via: "field", followUp });
	if (!policy?.selfPlan || !day || !time) throw new Refused(m.orders_plan_denied());
	return plan(tx, draft, followUp, day, time);
}

async function plan(
	tx: Transaction,
	draft: OrderDraft,
	followUp: Evidence,
	day: Temporal.PlainDate,
	time: string,
) {
	const { engineerId } = await asWorker();
	const scheduledFor = appointment(day, time);
	const [made] = await createOrders(tx, [
		{ ...draft, engineerId, scheduledFor, status: "scheduled" },
	]);
	// Keep the office's reports bell, without triggering intermediate acceptance automations.
	const { organizationId, user } = currentTenant();
	await tx.insert(orderRequest).values({
		organizationId,
		orderId: made.id,
		via: "field",
		userId: user.id,
		reporterName: user.name,
		decidedBy: user.id,
		decidedAt: Temporal.Now.instant(),
		followUp,
	});
	return made;
}

export async function createFollowUp(input: Submission) {
	const intent = input.clientKey
		? await creationIntent(input.clientKey, creationOwner(), { followUp: input }, [])
		: undefined;
	try {
		return await db.transaction(async (tx) => {
			const finish = intent && (await beginCreation(tx, intent));
			const made = await save(tx, input);
			await finish?.(made.number);
			return made;
		});
	} catch (error) {
		if (error instanceof AlreadyCreated) return { number: error.number };
		throw error;
	}
}
