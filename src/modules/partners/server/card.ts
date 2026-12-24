import { and, eq } from "drizzle-orm";

import { isOpenOrder } from "#lib/models.ts";
import { orderByNumber } from "#lib/orders/server/index.ts";
import { inTenant, requireModule, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { order } from "#lib/server/db/schema.ts";
import { readAt } from "#lib/server/live.ts";

import { closed } from "../model.ts";
import { type Share } from "./bridge.ts";
import { photosOf, returnedPhoto } from "./photos.ts";
import { outstanding, shareById } from "./records.ts";
import { partnership, partnerShare } from "./schema.ts";

function present(
	{ id, number, incoming, message, status, day, reason, conflicts, brief, note, result }: Share,
	name: string,
) {
	return {
		id,
		name,
		number,
		incoming,
		message,
		status,
		day,
		reason,
		conflicts,
		note,
		proposal: incoming ? brief : null,
		result: result && {
			hours: result.hours,
			parts: result.parts ?? [],
			photos: result.photos.length,
			signoff: result.signoff && {
				...result.signoff,
				signedAt: Temporal.Instant.from(result.signoff.signedAt),
			},
		},
	};
}
export async function card(number: string) {
	const at = readAt();
	const job = await orderByNumber(number, { id: order.id, status: order.status });
	const rows = await db
		.select({ share: partnerShare, name: partnership.name })
		.from(partnerShare)
		.innerJoin(...tenantJoin(partnership, partnerShare.partnerId))
		.where(and(inTenant(partnerShare), eq(partnerShare.orderId, job.id)));
	const incoming = rows.find(({ share }) => share.incoming)?.share;
	const open = isOpenOrder(job.status);
	const available = open && !(incoming && closed(incoming.status));
	const partners = available
		? await db
				.select({ id: partnership.id, name: partnership.name, peer: partnership.peer })
				.from(partnership)
				.where(and(inTenant(partnership), eq(partnership.state, "active")))
		: [];
	const selected = new Set(incoming?.result?.photos ?? incoming?.selectedPhotos);
	const photos =
		incoming && !closed(incoming.status)
			? (await photosOf(db, job.id)).map(({ id }) => ({ id, selected: selected.has(id) }))
			: [];
	return {
		photos,
		canFinish: open && !rows.some(({ share }) => outstanding(share) && !share.result),
		readAt: at,
		open,
		shares: rows.map(({ share, name }) => present(share, name)),
		partners: partners
			.filter(
				(row) =>
					!incoming?.path.includes(row.peer) &&
					!rows.some(({ share }) => outstanding(share) && share.path.at(-1) === row.peer),
			)
			.map(({ id, name }) => ({ value: String(id), label: name })),
	};
}

/** A local share and a position in the signed work, never a caller-supplied foreign photo id. */
export async function sharedPhoto(id: number, position: number) {
	requireModule("partners");
	const row = await shareById(db, id);
	return returnedPhoto(row, position);
}
