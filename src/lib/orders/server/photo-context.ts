import { and, eq } from "drizzle-orm";

import {
	currentTenant,
	inTenant,
	noteOwner,
	sameTenant,
	sharedOrderPhoto,
	tenantJoin,
} from "#lib/server/auth/index.ts";
import { db, type Runner, type Transaction } from "#lib/server/db/index.ts";
import { insertRows } from "#lib/server/db/parameters.ts";
import { equipment, orderPhoto, orderPhotoUnit, orderUnit } from "#lib/server/db/schema.ts";
import { collect } from "#lib/server/extensions.ts";
import { Refused } from "#lib/server/refused.ts";

import { photoPoints } from "../extensions.ts";
import type { PhotoContext } from "../photo-schema.ts";
import { photoFacts } from "../photos.ts";

/** The caller already scoped the job to this viewer. Only send data, never module functions. */
export async function pointsForPhotos(orderId: number | readonly number[], runner: Runner = db) {
	return (
		await collect(photoPoints, {
			orderIds: typeof orderId === "number" ? [orderId] : orderId,
			runner,
		})
	).flatMap((source) => source.points);
}

export const photoUnitJoin = and(
	sameTenant(orderPhotoUnit, orderPhoto),
	eq(orderPhotoUnit.photoId, orderPhoto.id),
);

export function photoValues(context: PhotoContext) {
	const { internal, unitId, phase, caption } = context;
	return {
		scope: internal ? "internal" : unitId ? "unit" : "order",
		phase,
		// Keep an earlier caption for the photographer if a unit moved and sharing stopped.
		caption: internal ? undefined : caption,
	} as const;
}

/** A missing assignment, a moved unit or a stale point rolls back the photo writes too. */
export async function linkPhotos(
	tx: Transaction,
	orderId: number,
	photoIds: number[],
	context: PhotoContext,
) {
	const { unitId, siteId, pointId, owner } = context;
	if (owner !== undefined && owner !== noteOwner()) throw new Refused(m.common_save_changed());
	if (!unitId) {
		if (pointId || siteId) throw new Refused(m.orders_photo_source_changed());
		return;
	}
	const [unit] = await tx
		.select({ siteId: equipment.siteId })
		.from(orderUnit)
		.innerJoin(...tenantJoin(equipment, orderUnit.equipmentId))
		.where(
			and(inTenant(orderUnit), eq(orderUnit.orderId, orderId), eq(orderUnit.equipmentId, unitId)),
		);
	if (!unit || unit.siteId !== siteId) throw new Refused(m.orders_photo_source_changed());
	const { organizationId } = currentTenant();
	await insertRows(
		tx,
		orderPhotoUnit,
		photoIds.map((photoId) => ({ organizationId, orderId, photoId, equipmentId: unitId, siteId })),
	);
	if (pointId) {
		const sources = await collect(photoPoints, { orderIds: [orderId], runner: tx });
		const source = sources.find((s) =>
			s.points.some((p) => p.id === pointId && p.unitId === unitId),
		);
		if (!source) throw new Refused(m.orders_photo_source_changed());
		await source.link(tx, pointId, photoIds);
	}
}

/** Close the gap between the last live update and signing. Older apps know only plain photos. */
export async function checkPhotoReview(tx: Transaction, orderId: number, reviewed?: string) {
	const shared = await tx
		.select({
			id: orderPhoto.id,
			unitId: orderPhotoUnit.equipmentId,
			caption: orderPhoto.caption,
		})
		.from(orderPhoto)
		.leftJoin(orderPhotoUnit, photoUnitJoin)
		.where(and(inTenant(orderPhoto), eq(orderPhoto.orderId, orderId), sharedOrderPhoto()));
	if (reviewed === undefined) {
		if (shared.some((photo) => photo.unitId || photo.caption))
			throw new Refused(m.orders_photo_update_app());
		return;
	}
	if (photoFacts(shared) !== reviewed)
		throw new Refused({ path: ["reviewedPhotos"], message: m.portal_photos_changed() });
}
