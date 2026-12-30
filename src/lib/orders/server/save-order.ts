/**
 * Saving the order form: a new order (`createFromForm()`) or an edited one (`updateFromForm()`).
 * Each is one transaction, so a refusal anywhere leaves nothing behind. Both check the form first
 * (`./order-input.ts`), then write the order, then let the modules save their parts
 * (`change.finish()`, see `beginOrderChange()`).
 */
import { and, eq } from "drizzle-orm";

import { idInTenant, inTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { order, orderSite } from "#lib/server/db/schema.ts";
import type { StoredFile } from "#lib/server/files/stored.ts";
import { refuseOtherParts } from "#lib/server/forms.ts";

import { AlreadyCreated, beginCreation, creationIntent } from "./creation-receipt.ts";
import { createOrders, setMeetingSite } from "./creation.ts";
import { beginOrderChange } from "./lifecycle.ts";
import { checkOrderInput, orderColumns, type OrderInput } from "./order-input.ts";
import { addOrderPhotos, withStoredPhotos } from "./photos.ts";
import { hasLabour } from "./time.ts";
import { setOrderUnits, unitIdsOf } from "./units.ts";

/** What the form for a new order sends besides the order's fields. */
interface Sent {
	photos: readonly File[];
	/** The form's own key: sending it again gives the order it made the first time. */
	clientKey?: string;
	/** Who filled the form in (`creationOwner()`), for a form with a key. */
	draftOwner?: string;
}

/**
 * Creates an order in the current tenant from the form; answers its number. The photos' files are
 * stored before the transaction, and deleted again if it fails or if the form was sent before.
 */
export async function createFromForm(
	input: OrderInput,
	{ photos, clientKey, draftOwner }: Sent,
): Promise<string> {
	try {
		return await withStoredPhotos(photos, async (stored) => {
			const intent = clientKey
				? await creationIntent(clientKey, draftOwner, input, photos)
				: undefined;
			return insertOrder(input, stored, intent);
		});
	} catch (error) {
		if (error instanceof AlreadyCreated) return error.number;
		throw error;
	}
}

/** The transaction of `createFromForm()`, with the photos' files in the store already. */
function insertOrder(
	input: OrderInput,
	photos: readonly StoredFile[],
	intent?: Awaited<ReturnType<typeof creationIntent>>,
) {
	return db.transaction(async (tx) => {
		// First of all: a form sent again stops here, whatever changed since.
		const recordReceipt = intent ? await beginCreation(tx, intent) : undefined;

		const change = await beginOrderChange(tx, null, input.status);
		const siteId = await checkOrderInput(tx, input);
		const columns = { ...orderColumns(input), ...change.columns };

		// Numbers it and logs it as created.
		const [created] = await createOrders(tx, [{ ...columns, units: input.equipmentIds, siteId }]);
		await change.finish(created, { form: input.modules ?? {}, after: columns });
		await addOrderPhotos(tx, created, photos);
		await recordReceipt?.(created.number);
		return created.number;
	});
}

/** The order an edit form saves, as the form had it: see `RecordForm` and `ExtensionSlot`. */
interface EditedOrder {
	id: number;
	/** The version it was filled from. */
	version: number;
	/** The keys of the modules' parts it showed. */
	parts: string[];
}

/**
 * Saves the edit form of one of the tenant's orders; answers its number. Refuses an order that
 * changed since the form was filled or can't be changed (invoiced, awaiting acceptance), and a form
 * without the parts of the modules that are on now; a 404 if there's no such order.
 */
export async function updateFromForm(edited: EditedOrder, input: OrderInput): Promise<string> {
	return db.transaction(async (tx) => {
		const change = await beginOrderChange(tx, edited.id, input.status, edited.version);
		const before = change.before!;
		await refuseOtherParts(tx, "orders.form", edited.parts);
		const siteId = await checkOrderInput(tx, input, before.type);

		const equipmentIds = [...new Set(input.equipmentIds)];
		const equipmentIdsBefore = (await unitIdsOf([before.id], tx)).get(before.id) ?? [];
		const columns = {
			...orderColumns(input),
			// Registered time decides the hours.
			...((await hasLabour(tx, before.id)) && { laborHours: before.laborHours }),
			...change.columns,
		};

		// Its site and units are its customer's, so they go before the customer changes. With the same
		// customer, the units it keeps stay, with what the modules keep about them.
		const [siteBefore] = await tx
			.delete(orderSite)
			.where(and(eq(orderSite.orderId, before.id), inTenant(orderSite)))
			.returning({ siteId: orderSite.siteId });
		if (before.customerId !== columns.customerId) await setOrderUnits(tx, before, []);
		await tx.update(order).set(columns).where(idInTenant(order, before.id));
		await setOrderUnits(tx, { id: before.id, customerId: columns.customerId }, equipmentIds);
		await setMeetingSite(tx, before.id, columns.customerId, siteId);

		// The modules' parts, then the log's entry, which names the units added and removed.
		await change.finish(
			{ id: before.id, number: before.number },
			{
				form: input.modules ?? {},
				before: { siteId: siteBefore?.siteId ?? null, equipmentIds: equipmentIdsBefore },
				after: { ...columns, siteId, equipmentIds },
			},
		);
		return before.number;
	});
}
