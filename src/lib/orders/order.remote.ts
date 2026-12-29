import { redirect } from "@sveltejs/kit";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import * as v from "valibot";

import { PLANNER_HOME } from "#lib/auth/shells.ts";
import { hiddenInt, id } from "#lib/schema.ts";
import { versionsOf } from "#lib/server/activity/version.ts";
import { idInTenant, idsInTenant, inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import {
	customer,
	customerSite,
	engineer,
	equipment,
	equipmentCategory,
	equipmentLocation,
	order,
	orderRequest,
	orderSite,
	user,
} from "#lib/server/db/schema.ts";
import type { StoredFile } from "#lib/server/files/stored.ts";
import { deletedTo, refuseOffParts, refuseOtherParts } from "#lib/server/forms.ts";
import { refreshRequested } from "#lib/server/lists/index.ts";
import { byKey, orNotFound } from "#lib/server/records.ts";
import { type Problem, Refused } from "#lib/server/refused.ts";
import { forMembers } from "#lib/server/remote-functions.ts";

import { appointment } from "./appointment.ts";
import { orderFields } from "./form/order-schema.ts";
import { getOrders, getOrderFacets } from "./list/order-list.remote.ts";
import {
	AlreadyCreated,
	beginCreation,
	creationIntent,
	creationOwner,
} from "./server/creation-receipt.ts";
import { checkWindow, createOrders, setMeetingSite } from "./server/creation.ts";
import { crewOf } from "./server/crew.ts";
import { fitsFollowUp } from "./server/follow-up.ts";
import { orderCommitted, tagOrders } from "./server/hooks.ts";
import { beginOrderChange } from "./server/lifecycle.ts";
import { orderByNumber } from "./server/lookup.ts";
import { removeOrder } from "./server/operations.ts";
import { addOrderPhotos, photosOf, withStoredPhotos } from "./server/photos.ts";
import { STANDARD_HOURLY_RATE, priceOrders } from "./server/pricing.ts";
import { hasLabour } from "./server/time.ts";
import { tenantOrderTypes } from "./server/types.ts";
import { onAnyUnit, setOrderUnits, unitIdsOf } from "./server/units.ts";
import { officeOrders, readWorkRecords } from "./server/work-record.ts";
import { offeredOrderTypes } from "./types.ts";

/**
 * Orders by number, each with everything on it: its work record (its units in their order, the
 * sites the work is at, the notes and the sign-off, see `readWorkRecord()`), its price, its modules'
 * tags, whether a customer reported it, and its photos. What its page shows, and its hover card (`OrderLink`): a
 * batch query, so the cards of a page's links come in one request (priced and tagged together), and
 * a hover card and the page share their answer. An unknown number (or another tenant's) is a 404 for
 * that number. Other orders for the same units are `getOrderHistory`. Each has the `version` its
 * edit form saves against, read before the rest (`versionsOf()`).
 */
export const getOrder = forMembers.query.batch(v.string(), async (numbers) => {
	const named = await db
		.select({ id: order.id })
		.from(order)
		.where(and(inList(order.number, numbers), inTenant(order)));
	const ids = named.map((one) => one.id);
	const versions = await versionsOf(db, "order", ids);
	const [found, records] = await Promise.all([
		db.query.order.findMany({
			columns: { externalId: false },
			where: idsInTenant(order, ids),
			with: { customer: true, engineer: true },
		}),
		officeOrders(numbers).then(readWorkRecords),
	]);
	const facts = found.map((one) => ({
		...one,
		equipmentIds: records.get(one.number)?.units.map((unit) => unit.id) ?? [],
		hourlyRate: one.engineer?.hourlyRate,
	}));
	const decider = alias(user, "decider");
	const [prices, tags, requests, photos, crews] = await Promise.all([
		priceOrders(facts, { items: true }),
		tagOrders(facts),
		// Reported in the customer portal: by whom, and what a planner decided.
		found.length
			? db
					.select({
						orderId: orderRequest.orderId,
						reporterName: orderRequest.reporterName,
						decidedAt: orderRequest.decidedAt,
						decidedBy: decider.name,
						rejectionReason: orderRequest.rejectionReason,
						fault: orderRequest.fault,
						followUp: orderRequest.followUp,
					})
					.from(orderRequest)
					.leftJoin(decider, eq(orderRequest.decidedBy, decider.id))
					.where(
						and(
							inList(
								orderRequest.orderId,
								found.map((one) => one.id),
							),
							inTenant(orderRequest),
						),
					)
			: [],
		photosOf(
			found.map((one) => one.id),
			{ gallery: true },
		),
		crewOf(ids),
	]);
	const notFound = (number: string) => m.orders_not_found({ number });
	const find = byKey(found, (one) => one.number, notFound);
	// A photo can be removed or reassigned on its source after the request was made.
	const sources = requests.flatMap(({ followUp }) =>
		followUp?.source && followUp.photoIds.length ? [followUp.source.id] : [],
	);
	const [referenced, sourceUnits] = await Promise.all([
		photosOf([...new Set(sources)], { gallery: true }),
		unitIdsOf(sources),
	]);
	const requestOf = new Map(
		requests.map(({ orderId, ...request }) => {
			const { followUp } = request;
			if (followUp?.source && followUp.photoIds.length) {
				const current = referenced.get(followUp.source.id) ?? [];
				const units = sourceUnits.get(followUp.source.id);
				followUp.photoIds = followUp.photoIds.filter((id) =>
					current.some(
						(photo) => photo.id === id && fitsFollowUp(photo.unitId, followUp.unit?.id, units),
					),
				);
			}
			return [orderId, request] as const;
		}),
	);

	return (number: string) => {
		const one = find(number);
		const i = found.indexOf(one);
		const record = orNotFound(records.get(number), notFound(number));
		const { units, sites, notes, time, colleagues, signoff, unsigned } = record;
		return {
			order: { ...one, siteId: record.siteId, units, version: versions.get(one.id) ?? 0 },
			sites,
			/** What was recorded on it in the field. */
			notes,
			workPerformed: record.workPerformed,
			/** The time registered on it. */
			time,
			/** Who works on it besides its engineer. */
			colleagues,
			/** Its engineer and colleagues, with the days of a job of several they work on it. */
			crew: crews.get(one.id) ?? [],
			signoff,
			unsigned,
			totals: { ...prices[i], laborRate: one.engineer?.hourlyRate ?? STANDARD_HOURLY_RATE },
			/** From the tenant's modules, e.g. a response time about to be missed. */
			tags: tags[i],
			/**
			 * If a customer reported it in the portal: who, the kind of fault they chose, and the
			 * planner's decision.
			 */
			request: requestOf.get(one.id) ?? null,
			/** Its photos (the report's, the engineer's and the office's), each deletable or not. */
			photos: (photos.get(one.id) ?? []).filter((p) => !p.internal),
			internalPhotos: (photos.get(one.id) ?? []).filter((p) => p.internal),
		};
	};
});

/** Earlier and later work on an order's units, for context on its page: the latest eight. */
export const getOrderHistory = forMembers.query(v.string(), async (number) => {
	const found = await orderByNumber(number, (where) =>
		db.query.order.findMany({
			where,
			columns: { id: true },
			with: { units: { columns: { equipmentId: true } } },
		}),
	);
	const equipmentIds = found.units.map((unit) => unit.equipmentId);
	if (!equipmentIds.length) return [];
	return db
		.select({
			id: order.id,
			number: order.number,
			type: order.type,
			status: order.status,
			createdAt: order.createdAt,
		})
		.from(order)
		.where(and(onAnyUnit(equipmentIds), ne(order.id, found.id), inTenant(order)))
		.orderBy(desc(order.createdAt))
		.limit(8);
});

/** Everything the order form needs to choose from. */
export const getOrderFormOptions = forMembers.query(async () => {
	const [customers, equipments, engineers, sites] = await Promise.all([
		db
			.select({
				id: customer.id,
				code: customer.code,
				name: customer.name,
				city: customer.city,
				contactName: customer.contactName,
				phone: customer.phone,
				email: customer.email,
			})
			.from(customer)
			.where(inTenant(customer))
			.orderBy(asc(customer.name)),
		db
			.select({
				id: equipment.id,
				customerId: equipment.customerId,
				name: equipment.name,
				model: equipment.model,
				manufacturer: equipment.manufacturer,
				serialNumber: equipment.serialNumber,
				/** The name of its location at the site, if it has one. */
				location: equipmentLocation.name,
				/** The customer's site it's at, to pick the units of a site together. */
				site: { id: customerSite.id, name: customerSite.name },
				/** The specialty of the engineers who service its category, if any. */
				specialty: equipmentCategory.specialty,
			})
			.from(equipment)
			.innerJoin(...tenantJoin(customerSite, equipment.siteId))
			.leftJoin(...tenantJoin(equipmentLocation, equipment.locationId))
			.innerJoin(...tenantJoin(equipmentCategory, equipment.categoryId))
			.where(inTenant(equipment))
			// By site, then as the customer names them (`Deur 01`, `Deur 02`, …), then by make.
			.orderBy(
				asc(customerSite.name),
				asc(sql`coalesce(${equipment.name}, ${equipment.manufacturer}) collate nocase`),
				asc(equipment.model),
				asc(equipment.serialNumber),
			),
		db
			.select({
				id: engineer.id,
				name: engineer.name,
				specialty: engineer.specialty,
				active: engineer.active,
			})
			.from(engineer)
			.where(inTenant(engineer))
			.orderBy(asc(engineer.name)),
		db
			.select({
				id: customerSite.id,
				customerId: customerSite.customerId,
				name: customerSite.name,
				address: customerSite.address,
				postalCode: customerSite.postalCode,
				city: customerSite.city,
				contactName: customerSite.contactName,
				contactPhone: customerSite.contactPhone,
				contactEmail: customerSite.contactEmail,
			})
			.from(customerSite)
			.where(inTenant(customerSite))
			.orderBy(asc(customerSite.name), asc(customerSite.id)),
	]);
	return { customers, equipments, engineers, sites, draftOwner: creationOwner() };
});

const orderSchema = v.object(orderFields);

type OrderInput = v.InferOutput<typeof orderSchema>;

/** The order an edit form saves, as the form had it: see `RecordForm` and `ExtensionSlot`. */
interface EditedOrder {
	id: number;
	/** The version it was filled from. */
	version: number;
	/** The keys of the modules' parts it showed. */
	parts: string[];
}

/**
 * Creates or updates an order in the current tenant, with the parts the tenant's modules add to the
 * form (`modules`, saved through `orders.saving`, see `beginOrderChange()`); returns its number.
 * Throws a `Refused` when the `edited` order changed since its form was filled, its input is wrong,
 * or a module can't save its part or let go of a unit, on the form's fields.
 */
async function saveOrder(
	edited: EditedOrder | null,
	input: OrderInput,
	/** Photos to put on it, in the store already (`withStoredPhotos()`). */
	photos: readonly StoredFile[] = [],
	intent?: Awaited<ReturnType<typeof creationIntent>>,
) {
	const {
		modules,
		siteId: _siteId,
		scheduledUntil,
		untilTime,
		scheduledTime,
		equipmentIds: units,
		...fields
	} = input;
	const equipmentIds = [...new Set(units)];

	return db.transaction(async (tx) => {
		const receipt = intent ? await beginCreation(tx, intent) : undefined;
		// Refused for an order that changed since, or can't be changed (invoiced, awaiting
		// acceptance), or a 404.
		const change = await beginOrderChange(tx, edited?.id ?? null, fields.status, edited?.version);
		const existing = change.before;
		if (edited) await refuseOtherParts(tx, "orders.form", edited.parts);
		const workSite = await refuseProblems(tx, input);
		if (Boolean(scheduledUntil) !== Boolean(untilTime))
			throw new Refused({ path: ["scheduledUntil"], message: m.orders_window_invalid() });
		// A type the tenant hid is no choice, unless the order has it already.
		if (!offeredOrderTypes(tenantOrderTypes(), existing?.type).includes(fields.type)) {
			throw new Refused({ path: ["type"], message: m.orders_type_hidden_refused() });
		}
		const unitsBefore = existing
			? ((await unitIdsOf([existing.id], tx)).get(existing.id) ?? [])
			: [];

		const values = {
			...fields,
			scheduledUntil: scheduledUntil ? appointment(scheduledUntil, untilTime ?? "00:00") : null,
			scheduledFor: fields.scheduledFor
				? appointment(fields.scheduledFor, scheduledTime ?? "00:00")
				: null,
			// Registered time decides the hours.
			...(existing && (await hasLabour(tx, existing.id)) && { laborHours: existing.laborHours }),
			// The status, with the completion date that follows from it.
			...change.columns,
		};

		checkWindow(values.scheduledFor, values.scheduledUntil);
		let previousSite: number | null = null;
		let orderId: number;
		let number: string;
		if (existing) {
			orderId = existing.id;
			const [previous] = await tx
				.delete(orderSite)
				.where(and(eq(orderSite.orderId, orderId), inTenant(orderSite)))
				.returning({ siteId: orderSite.siteId });
			previousSite = previous?.siteId ?? null;
			number = existing.number;
			// Its units are its customer's: they go before the customer can change. Otherwise the
			// units it keeps stay (with what the modules keep about them).
			if (existing.customerId !== values.customerId) await setOrderUnits(tx, existing, []);
			await tx.update(order).set(values).where(idInTenant(order, orderId));
			await setOrderUnits(tx, { id: orderId, customerId: values.customerId }, equipmentIds);
			await setMeetingSite(tx, orderId, values.customerId, workSite);
		} else {
			// Checked, numbered and logged as created there.
			[{ id: orderId, number }] = await createOrders(tx, [
				{ ...values, units: equipmentIds, siteId: workSite },
			]);
		}

		// The modules' parts of it, e.g. its materials, and the stock that follows its status; then
		// its entry, the units by id, in their order (the log names those added and removed).
		await change.finish(
			{ id: orderId, number },
			{
				form: modules ?? {},
				before: { siteId: previousSite, equipmentIds: unitsBefore },
				after: { ...values, siteId: workSite, equipmentIds },
			},
		);
		await addOrderPhotos(tx, { id: orderId, number }, photos);
		await receipt?.(number);
		return number;
	});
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

/**
 * Refuses the form if it has a part of a module the tenant doesn't have, or the order's references
 * are wrong, each problem on its field.
 */
async function refuseProblems(tx: Transaction, input: OrderInput) {
	refuseOffParts(input.modules ?? {});
	const { problems, siteId } = await checkReferences(tx, input);
	Refused.check(problems);
	return siteId;
}

export const createOrder = forMembers.form(
	v.object({
		...orderFields,
		/** The form in steps for a phone takes photos along. */
		photos: v.optional(v.array(v.file()), []),
		/** Whose pages it was made on, to show the order there: the planner's for a phone, or the office's. */
		on: v.optional(v.picklist(["planner", "office"]), "office"),
		/** Older installed apps and desktop forms still use the redirect below. */
		clientKey: v.optional(v.pipe(v.string(), v.uuid())),
		draftOwner: v.optional(v.string()),
	}),
	async ({ photos, on, clientKey, draftOwner, ...input }) => {
		let number: string;
		try {
			number = await withStoredPhotos(photos, async (stored) => {
				const intent = clientKey
					? await creationIntent(clientKey, draftOwner, input, photos)
					: undefined;
				return saveOrder(null, input, stored, intent);
			});
		} catch (error) {
			if (!(error instanceof AlreadyCreated)) throw error;
			number = error.number;
		}
		if (clientKey) return { number };
		redirect(303, on === "planner" ? `${PLANNER_HOME}/${number}` : `/orders/${number}`);
	},
);

export const updateOrder = forMembers.form(
	v.object({
		id: id(),
		version: hiddenInt(),
		parts: v.optional(v.array(v.string()), []),
		...orderFields,
	}),
	async (data) => {
		const { id, version, parts, ...input } = data;
		const number = await saveOrder({ id, version, parts }, input);
		void getOrder(number).refresh();
		// Its units may have changed.
		void getOrderHistory(number).refresh();
		orderCommitted({ number });
		redirect(303, `/orders/${number}`);
	},
);

/** Deletes an order, if that can be undone: its page asks nothing first. */
export const deleteOrder = forMembers.form(v.object({ id: id() }), async ({ id }) => {
	const result = await removeOrder(id, { required: true });
	await refreshRequested(getOrders, getOrderFacets);
	return deletedTo("/orders", result);
});
