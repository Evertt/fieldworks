import { redirect } from "@sveltejs/kit";
import { and, asc, count, eq, sql, ne } from "drizzle-orm";
import * as v from "valibot";

import { equipmentSubject } from "#lib/activity/index.ts";
import { doneOrderStatuses } from "#lib/models.ts";
import { hiddenInt, id } from "#lib/schema.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { refuseIfChanged, versionsOf } from "#lib/server/activity/version.ts";
import {
	currentTenant,
	idInTenant,
	idsInTenant,
	inTenant,
	tenantJoin,
} from "#lib/server/auth/index.ts";
import { refuseIfReferenced } from "#lib/server/db/errors.ts";
import { db, type Runner, type Transaction } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import {
	customer,
	customerSite,
	equipment,
	equipmentCategory,
	equipmentLocation,
	order,
	orderUnit,
} from "#lib/server/db/schema.ts";
import { deletedTo } from "#lib/server/forms.ts";
import { refreshRequested } from "#lib/server/lists/index.ts";
import { orNotFound, byKey } from "#lib/server/records.ts";
import { type Problem, Refused } from "#lib/server/refused.ts";
import { forMembers } from "#lib/server/remote-functions.ts";

import { equipmentFields, newLocationToken } from "./form/equipment-schema.ts";
import { getEquipmentList, getEquipmentFacets } from "./list/equipment-list.remote.ts";
import { removeEquipment } from "./server/equipment.ts";
import { locationAt } from "./server/locations.ts";
import { newQrToken } from "./server/qr.ts";

/**
 * Units by serial number, each with its owner, site, category and location, how many orders it has
 * (which keep it from being moved) and when it was last serviced: what its page shows, and its
 * hover card (`EquipmentLink`). A batch query, so the cards of a page's links come in one request,
 * and a hover card and the page share their answer. An unknown serial number (or another tenant's)
 * is a 404 for that one. Its service history is `getServiceHistory`
 * (`detail/service-history.remote.ts`). Each has the `version` its edit form saves against, read
 * before the rest (`versionsOf()`).
 */
export const getEquipment = forMembers.query.batch(v.string(), async (serialNumbers) => {
	const named = await db
		.select({ id: equipment.id })
		.from(equipment)
		.where(and(inList(equipment.serialNumber, serialNumbers), inTenant(equipment)));
	const ids = named.map((one) => one.id);
	const versions = await versionsOf(db, "equipment", ids);
	const units = await db.query.equipment.findMany({
		where: idsInTenant(equipment, ids),
		with: {
			customer: true,
			site: true,
			category: { columns: { id: true, name: true } },
			location: { columns: { id: true, name: true, description: true } },
		},
	});
	const counts = units.length
		? await db
				.select({
					equipmentId: orderUnit.equipmentId,
					orderCount: count(),
					// When its latest completed or invoiced order was completed.
					lastService: sql<Temporal.Instant | null>`max(case when ${inList(
						order.status,
						doneOrderStatuses,
					)} then ${order.completedAt} end)`.mapWith(order.completedAt),
				})
				.from(orderUnit)
				.innerJoin(...tenantJoin(order, orderUnit.orderId))
				.where(
					and(
						inList(
							orderUnit.equipmentId,
							units.map((unit) => unit.id),
						),
						inTenant(orderUnit),
					),
				)
				.groupBy(orderUnit.equipmentId)
		: [];
	const find = byKey(
		units,
		(unit) => unit.serialNumber,
		(serial) => m.equipment_serial_not_found({ serial }),
	);
	const countsOf = new Map(counts.map((row) => [row.equipmentId, row]));

	return (serialNumber: string) => {
		const unit = find(serialNumber);
		const counted = countsOf.get(unit.id);
		return {
			unit: { ...unit, version: versions.get(unit.id) ?? 0 },
			orderCount: counted?.orderCount ?? 0,
			lastService: counted?.lastService ?? null,
		};
	};
});

/**
 * Everything the equipment form needs to choose from: the tenant's customers, their sites and the
 * sites' locations, and its categories in their order.
 */
export const getEquipmentFormOptions = forMembers.query(async () => {
	const [customers, sites, locations, categories] = await Promise.all([
		db
			.select({ id: customer.id, code: customer.code, name: customer.name })
			.from(customer)
			.where(inTenant(customer))
			.orderBy(asc(customer.name)),
		db
			.select({
				id: customerSite.id,
				customerId: customerSite.customerId,
				name: customerSite.name,
				city: customerSite.city,
			})
			.from(customerSite)
			.where(inTenant(customerSite))
			.orderBy(asc(customerSite.name), asc(customerSite.id)),
		db
			.select({
				id: equipmentLocation.id,
				siteId: equipmentLocation.siteId,
				name: equipmentLocation.name,
			})
			.from(equipmentLocation)
			.where(inTenant(equipmentLocation))
			.orderBy(asc(equipmentLocation.position), asc(equipmentLocation.id)),
		db
			.select({ id: equipmentCategory.id, name: equipmentCategory.name })
			.from(equipmentCategory)
			.where(inTenant(equipmentCategory))
			.orderBy(asc(equipmentCategory.position), asc(equipmentCategory.id)),
	]);
	return { customers, sites, locations, categories };
});

type EquipmentInput = v.InferOutput<v.ObjectSchema<typeof equipmentFields, undefined>>;

/**
 * Checks what the schema can't: a serial number unique within the tenant, a category of the
 * tenant, a customer of the tenant, a site of that customer and a location at that site (or the
 * name of a new one), and not moving a unit with orders. `existing` must already be checked to be
 * in the tenant.
 */
async function checkUnit(
	runner: Runner,
	existing: typeof equipment.$inferSelect | undefined,
	input: EquipmentInput,
): Promise<Problem[]> {
	const problems: Problem[] = [];
	const sameSerial = await runner.query.equipment.findFirst({
		columns: { id: true },
		where: and(
			inTenant(equipment),
			eq(equipment.serialNumber, input.serialNumber),
			existing ? ne(equipment.id, existing.id) : undefined,
		),
	});
	if (sameSerial) {
		problems.push({ path: ["serialNumber"], message: m.equipment_serial_taken() });
	}
	const category = await runner.query.equipmentCategory.findFirst({
		columns: { id: true },
		where: idInTenant(equipmentCategory, input.categoryId),
	});
	if (!category) {
		problems.push({ path: ["categoryId"], message: m.equipment_category_unknown() });
	}
	const owner = await runner.query.customer.findFirst({
		columns: { id: true },
		where: idInTenant(customer, input.customerId),
	});
	// One of the customer's sites (which makes it the tenant's too).
	const site = owner
		? await runner.query.customerSite.findFirst({
				columns: { id: true },
				where: and(
					idInTenant(customerSite, input.siteId),
					eq(customerSite.customerId, input.customerId),
				),
			})
		: undefined;
	if (owner && !site) {
		problems.push({ path: ["siteId"], message: m.equipment_site_unknown() });
	}
	if (input.locationId === newLocationToken) {
		if (!input.newLocationName) {
			problems.push({ path: ["newLocationName"], message: m.equipment_location_name_required() });
		}
	} else if (site && input.locationId !== null) {
		// One of the site's (which makes it the tenant's too).
		const location = await runner.query.equipmentLocation.findFirst({
			columns: { id: true },
			where: and(
				idInTenant(equipmentLocation, input.locationId),
				eq(equipmentLocation.siteId, site.id),
			),
		});
		if (!location) {
			problems.push({ path: ["locationId"], message: m.equipment_location_unknown() });
		}
	}
	if (!owner) {
		problems.push({ path: ["customerId"], message: m.equipment_customer_unknown() });
	} else if (existing && existing.customerId !== input.customerId) {
		const [{ total }] = await runner
			.select({ total: count() })
			.from(orderUnit)
			.where(and(eq(orderUnit.equipmentId, existing.id), inTenant(orderUnit)));
		if (total) {
			problems.push({ path: ["customerId"], message: m.equipment_move_refused({ count: total }) });
		}
	}
	if (Temporal.PlainDate.compare(input.warrantyUntil, input.installedAt) < 0) {
		problems.push({ path: ["warrantyUntil"], message: m.equipment_warranty_before_installed() });
	}
	return problems;
}

/**
 * The unit's fields as stored, in `tx`: at the location chosen, or at the one the form adds (or
 * the site's of that name, if it has one already).
 */
async function storedFields(tx: Transaction, input: EquipmentInput) {
	const { locationId, newLocationName, ...fields } = input;
	return {
		...fields,
		locationId:
			locationId === newLocationToken
				? await locationAt(tx, input.siteId, newLocationName!)
				: locationId,
	};
}

export const createEquipment = forMembers.form(v.object(equipmentFields), async (input) => {
	const { organizationId } = currentTenant();
	Refused.check(await checkUnit(db, undefined, input));
	await db.transaction(async (tx) => {
		const fields = await storedFields(tx, input);
		const [created] = await tx
			.insert(equipment)
			.values({ ...fields, organizationId, qrToken: newQrToken() })
			.returning({ id: equipment.id });
		const subject = equipmentSubject({ id: created.id, serialNumber: input.serialNumber });
		await recordActivity(tx, { action: "created", subject });
	});
	if (input.locationId === newLocationToken) void getEquipmentFormOptions().refresh();
	redirect(303, `/equipment/${encodeURIComponent(input.serialNumber)}`);
});

export const updateEquipment = forMembers.form(
	v.object({ id: id(), version: hiddenInt(), ...equipmentFields }),
	async (data) => {
		const { id, version, ...input } = data;
		// Records of optional modules (e.g. a service contract covering it) belong to the unit's
		// current customer too; the database refuses the move while they exist.
		await refuseIfReferenced(
			() =>
				db.transaction(async (tx) => {
					const existing = orNotFound(
						await tx.query.equipment.findFirst({ where: idInTenant(equipment, id) }),
						m.equipment_not_found(),
					);
					await refuseIfChanged(tx, { type: "equipment", id }, version);
					Refused.check(await checkUnit(tx, existing, input));
					const fields = await storedFields(tx, input);
					await tx.update(equipment).set(fields).where(idInTenant(equipment, id));
					const subject = equipmentSubject({ id, serialNumber: input.serialNumber });
					await recordActivity(tx, { action: "updated", subject, before: existing, after: fields });
				}),
			{ path: ["customerId"], message: m.equipment_move_refused_records() },
		);
		void getEquipment(input.serialNumber).refresh();
		if (input.locationId === newLocationToken) void getEquipmentFormOptions().refresh();
		redirect(303, `/equipment/${encodeURIComponent(input.serialNumber)}`);
	},
);

/** Deletes a unit, if that can be undone: its page asks nothing first. */
export const deleteEquipment = forMembers.form(v.object({ id: id() }), async ({ id }) => {
	const result = await removeEquipment(id, { required: true });
	await refreshRequested(getEquipmentList, getEquipmentFacets);
	return deletedTo("/equipment", result);
});
