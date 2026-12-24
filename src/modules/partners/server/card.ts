import { and, eq } from "drizzle-orm";

import { isOpenOrder } from "#lib/models.ts";
import { orderByNumber } from "#lib/orders/server/index.ts";
import { idInTenant, inTenant, requireModule, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { order, orderPhoto } from "#lib/server/db/schema.ts";
import { photoStore } from "#lib/server/files/photos.ts";
import { serveStoredFile } from "#lib/server/files/stored.ts";
import { readAt } from "#lib/server/live.ts";

import { closed } from "../model.ts";
import { opposite, type Share } from "./bridge.ts";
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
	const available =
		open && !rows.some(({ share }) => outstanding(share)) && !(incoming && closed(incoming.status));
	const partners = available
		? await db
				.select({ id: partnership.id, name: partnership.name, peer: partnership.peer })
				.from(partnership)
				.where(and(inTenant(partnership), eq(partnership.state, "active")))
		: [];
	return {
		readAt: at,
		open,
		shares: rows.map(({ share, name }) => present(share, name)),
		partners: partners
			.filter((row) => !incoming?.path.includes(row.peer))
			.map(({ id, name }) => ({ value: String(id), label: name })),
	};
}

/** A local share and a position in the signed work, never a caller-supplied foreign photo id. */
export async function sharedPhoto(id: number, position: number) {
	requireModule("partners");
	const row = await shareById(db, id);
	return serveStoredFile(
		{ type: "order", id: String(row.orderId) },
		async () => {
			const photo = row.result?.photos[position];
			if (row.incoming || !photo) return undefined;
			return opposite(db, row, async (other) => {
				if (!other.incoming || other.result?.photos[position] !== photo) return undefined;
				return (
					await db
						.select({ objectKey: orderPhoto.objectKey, contentType: orderPhoto.contentType })
						.from(orderPhoto)
						.where(and(idInTenant(orderPhoto, photo), eq(orderPhoto.orderId, other.orderId)))
				)[0];
			});
		},
		photoStore(),
	);
}
