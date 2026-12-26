/**
 * Where a QR code (`/q/<token>`, see `../qr.ts`) leads. A token is looked up across the tenants,
 * the one place that does so on purpose: the code doesn't say whose it is. Whoever scans it only
 * gets there through a membership of the record's tenant (`src/routes/q/[token]/+server.ts`), so
 * another tenant's code is a 404 for them, as if it didn't exist.
 */
import { eq } from "drizzle-orm";

import type { ShellName } from "#lib/auth/index.ts";
import { mayReadIn } from "#lib/server/access/index.ts";
import { viewerIn } from "#lib/server/access/viewer.ts";
import { db } from "#lib/server/db/index.ts";
import { equipment, equipmentLocation } from "#lib/server/db/schema.ts";

import { oldQrCodePattern, qrTokenPattern } from "../qr.ts";

/** A new QR code's token: 24 hex digits, from the platform's cryptographic random numbers. */
export function newQrToken() {
	const bytes = crypto.getRandomValues(new Uint8Array(12));
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** What a QR code is on: a unit (by its serial number, which its pages go by) or a location. */
export type QrTarget =
	| { kind: "unit"; organizationId: string; id: number; serialNumber: string }
	| { kind: "location"; organizationId: string; id: number };

/**
 * The units or locations whose code has `token`, in whichever tenant: none for an unknown one, one
 * for a code of ours. An old label's id may be on more, each in the organization that has the unit.
 */
export async function findQrTargets(token: string): Promise<QrTarget[]> {
	const old = oldQrCodePattern.test(token);
	if (!old && !qrTokenPattern.test(token)) return [];
	const units = await db
		.select({
			organizationId: equipment.organizationId,
			id: equipment.id,
			serialNumber: equipment.serialNumber,
		})
		.from(equipment)
		.where(eq(old ? equipment.oldQrCode : equipment.qrToken, token))
		.orderBy(equipment.id);
	if (units.length) return units.map((unit) => ({ kind: "unit", ...unit }));
	const locations = await db
		.select({ organizationId: equipmentLocation.organizationId, id: equipmentLocation.id })
		.from(equipmentLocation)
		.where(eq(old ? equipmentLocation.oldQrCode : equipmentLocation.qrToken, token))
		.orderBy(equipmentLocation.id);
	return locations.map((location) => ({ kind: "location", ...location }));
}

/**
 * Who scans a code, as it decides where it leads: the shell they work in (`shellOf()`), the
 * office, a field engineer's portal, or the customer portal, where it opens the unit's page (with
 * "report a breakdown" as its main button) or the location's page.
 */
export type QrViewer = ShellName;

/**
 * What the code with `token` is on and who `userId` is there, if they're a member of its tenant;
 * nothing otherwise (no such code, or another tenant's), which is a 404 for them. By their shell
 * there (`shellOf()`): a field engineer is led to the portal, a customer's contact to the customer
 * portal if it's on their customer's unit or location at a site they see (another customer's is a
 * 404 for them too: the access registry's `equipment` and `location` rules, asked as them in the
 * code's tenant, which the scan may come before it's their current one), everyone else to the
 * office's pages. If an old label is on units of several of their organizations, the one they're in
 * (`current`) goes first.
 */
export async function resolveQrCode(
	token: string,
	userId: string,
	current?: string,
): Promise<{ target: QrTarget; viewer: QrViewer } | undefined> {
	const targets = await findQrTargets(token);
	const here = (target: QrTarget) => Number(target.organizationId === current);
	for (const target of targets.sort((a, b) => here(b) - here(a))) {
		const asking = await viewerIn(target.organizationId, userId);
		if (!asking) continue;
		if (asking.audience === "customer") {
			const subject = { type: target.kind === "unit" ? "equipment" : "location", id: target.id };
			if (!(await mayReadIn(target.organizationId, asking, subject))) continue;
		}
		return { target, viewer: asking.audience };
	}
	return undefined;
}

/**
 * The page a code leads `viewer` to: the office's page of the unit or location, the engineer
 * portal's, with the engineer's open orders for it, or the customer portal's: the unit's page (what
 * it is, its state, "report a breakdown"), or the location with its units and documents. The customer's carry `via=qr`, which the report form keeps with a report made from
 * there (`order_request.via`), so the unit's timeline can say it came in through the QR code.
 */
export function qrDestination(target: QrTarget, viewer: QrViewer): string {
	if (target.kind === "unit") {
		const serial = encodeURIComponent(target.serialNumber);
		if (viewer === "customer") return `/portal/equipment/${serial}?via=qr`;
		return viewer === "engineer" ? `/my/equipment/${serial}` : `/equipment/${serial}`;
	}
	if (viewer === "customer") return `/portal/locations/${target.id}?via=qr`;
	return viewer === "engineer" ? `/my/locations/${target.id}` : `/equipment/locations/${target.id}`;
}
