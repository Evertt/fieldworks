import { and, eq } from "drizzle-orm";

import { idInTenant, inTenant } from "#lib/server/auth/index.ts";
import { db, type Runner } from "#lib/server/db/index.ts";
import { orderPhoto } from "#lib/server/db/schema.ts";
import { afterCommit } from "#lib/server/db/serialize.ts";
import { photoStore } from "#lib/server/files/photos.ts";
import type { FileStore } from "#lib/server/files/store.ts";
import { serveStoredFile } from "#lib/server/files/stored.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";

import { closed } from "../model.ts";
import { opposite, type Share } from "./bridge.ts";
import { shareById, update } from "./records.ts";

export function photosOf(tx: Runner, orderId: number) {
	return tx
		.select({
			id: orderPhoto.id,
			objectKey: orderPhoto.objectKey,
			contentType: orderPhoto.contentType,
		})
		.from(orderPhoto)
		.where(and(inTenant(orderPhoto), eq(orderPhoto.orderId, orderId)))
		.orderBy(orderPhoto.position);
}
type Photo = Awaited<ReturnType<typeof photosOf>>[number];
const key = (sender: Share, id: number) =>
	sender.organizationId + "/partner-photos/" + sender.key + "/" + id;

async function copy(store: FileStore, photo: Photo, destination: string) {
	const bytes = orNotFound(await store.get(photo.objectKey), m.common_error_not_found());
	await store.put(destination, bytes, photo.contentType);
	return bytes;
}
export function queueCopies(sender: Share, photos: Photo[]) {
	for (const photo of photos) {
		const destination = key(sender, photo.id);
		const store = photoStore();
		afterCommit(async () => {
			await copy(store, photo, destination);
		});
	}
}

/** Before completion the contractor can change the selection. Afterwards sharing is additive. */
export function choosePhoto(id: number, photoId: number, include: boolean) {
	return db.transaction(async (tx) => {
		const row = await shareById(tx, id);
		if (!row.incoming || closed(row.status)) throw new Refused(m.partnerships_invalid());
		const photo = orNotFound(
			await tx.query.orderPhoto.findFirst({
				where: and(idInTenant(orderPhoto, photoId), eq(orderPhoto.orderId, row.orderId)),
			}),
			m.common_error_not_found(),
		);
		const selected = new Set(row.result?.photos ?? row.selectedPhotos ?? []);
		if (selected.has(photoId) === include) return;
		if (include) selected.add(photoId);
		else if (row.result) throw new Refused(m.partnerships_invalid());
		else selected.delete(photoId);
		const selectedPhotos = [...selected];
		const result = row.result && {
			...row.result,
			photos: selectedPhotos,
			photoTypes: { ...row.result.photoTypes, [photoId]: photo.contentType },
		};
		await update(tx, row, { selectedPhotos, result });
		if (result)
			await opposite(tx, row, async (sender) => {
				await update(tx, sender, { result });
				queueCopies(sender, [photo]);
			});
	});
}

/** Retry an interrupted copy from a verified mirror. No peer lookup for a locally stored result. */
export async function returnedPhoto(row: Share, position: number) {
	const store = photoStore();
	const id = row.result?.photos[position];
	const destination = id ? key(row, id) : "";
	let source: Photo | undefined;
	async function original() {
		if (!id) return undefined;
		return opposite(db, row, async (other) => {
			if (!other.incoming || other.result?.photos[position] !== id) return undefined;
			return db.query.orderPhoto.findFirst({
				where: and(idInTenant(orderPhoto, id), eq(orderPhoto.orderId, other.orderId)),
			});
		});
	}
	return serveStoredFile(
		{ type: "order", id: String(row.orderId) },
		async () => {
			if (!id || row.incoming) return undefined;
			const type = row.result?.photoTypes?.[id];
			if (!type) source = await original();
			const contentType = type ?? source?.contentType;
			return contentType ? { objectKey: destination, contentType } : undefined;
		},
		{
			...store,
			async get(path) {
				const local = await store.get(path);
				if (local) return local;
				const photo = source ?? (await original());
				return photo ? copy(store, photo, path) : null;
			},
		},
	);
}
