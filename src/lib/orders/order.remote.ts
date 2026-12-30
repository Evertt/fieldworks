import { redirect } from "@sveltejs/kit";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import * as v from "valibot";

import { PLANNER_HOME } from "#lib/auth/shells.ts";
import { hiddenInt, id } from "#lib/schema.ts";
import { versionsOf } from "#lib/server/activity/version.ts";
import { idsInTenant, inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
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
	user,
} from "#lib/server/db/schema.ts";
import { deletedTo } from "#lib/server/forms.ts";
import { refreshRequested } from "#lib/server/lists/index.ts";
import { byKey, orNotFound } from "#lib/server/records.ts";
import { forMembers } from "#lib/server/remote-functions.ts";

import { orderFields } from "./form/order-schema.ts";
import { getOrders, getOrderFacets } from "./list/order-list.remote.ts";
import { creationOwner } from "./server/creation-receipt.ts";
import { crewOf } from "./server/crew.ts";
import { fitsFollowUp } from "./server/follow-up.ts";
import { orderCommitted, tagOrders } from "./server/hooks.ts";
import { orderByNumber } from "./server/lookup.ts";
import { removeOrder } from "./server/operations.ts";
import { photosOf } from "./server/photos.ts";
import { STANDARD_HOURLY_RATE, priceOrders } from "./server/pricing.ts";
import { createFromForm, updateFromForm } from "./server/save-order.ts";
import { onAnyUnit, unitIdsOf } from "./server/units.ts";
import { officeOrders, readWorkRecords } from "./server/work-record.ts";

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
		const number = await createFromForm(input, { photos, clientKey, draftOwner });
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
		const number = await updateFromForm({ id, version, parts }, input);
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
