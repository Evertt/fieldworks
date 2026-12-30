import { and, asc, eq } from "drizzle-orm";

import type { PhotoPoint } from "#lib/orders/extensions.ts";
import { currentTenant, inTenant, sameTenant, tenantJoin } from "#lib/server/auth/index.ts";
import type { Runner, Transaction } from "#lib/server/db/index.ts";
import { inList, insertRows } from "#lib/server/db/parameters.ts";

import { checklist, checklistPhoto, checklistResult } from "./schema.ts";

/** Offer only live points of this order. The save reads them again inside its transaction. */
export async function checklistPhotoPoints({
	runner,
	orderIds,
}: {
	runner: Runner;
	orderIds: readonly number[];
}) {
	const rows = await runner
		.select({
			id: checklistResult.id,
			unitId: checklist.equipmentId,
			text: checklistResult.text,
			group: checklistResult.group,
			photoId: checklistPhoto.photoId,
		})
		.from(checklistResult)
		.innerJoin(...tenantJoin(checklist, checklistResult.checklistId))
		.leftJoin(
			checklistPhoto,
			and(
				sameTenant(checklistPhoto, checklistResult),
				eq(checklistPhoto.pointId, checklistResult.id),
			),
		)
		.where(and(inTenant(checklistResult), inList(checklist.orderId, orderIds)))
		.orderBy(asc(checklistResult.position));
	const points = new Map<number, PhotoPoint>();
	for (const { id, unitId, text, group, photoId } of rows) {
		const point: PhotoPoint = points.get(id) ?? {
			id,
			unitId,
			text: group ? `${group} · ${text}` : text,
			photoIds: [],
		};
		if (photoId) point.photoIds.push(photoId);
		points.set(id, point);
	}
	return {
		points: [...points.values()],
		async link(tx: Transaction, pointId: number, photoIds: number[]) {
			const { organizationId } = currentTenant();
			await insertRows(
				tx,
				checklistPhoto,
				photoIds.map((photoId) => ({ organizationId, pointId, photoId })),
			);
		},
	};
}
