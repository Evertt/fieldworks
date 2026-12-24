import { recordActivity } from "#lib/server/activity/index.ts";
import { refuseIfChanged, versionsOf } from "#lib/server/activity/version.ts";
import { currentTenant, inTenant } from "#lib/server/auth/index.ts";
import { db, type Runner } from "#lib/server/db/index.ts";
import { companyDetails } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";

/** Public details, shared by every document. Never expose the tenant key. */
export async function letterhead(runner: Runner = db) {
	const [row] = await runner.select().from(companyDetails).where(inTenant(companyDetails));
	return {
		address: row?.address ?? null,
		phone: row?.phone ?? null,
		email: row?.email ?? null,
		website: row?.website ?? null,
		registration: row?.registration ?? null,
		vatNumber: row?.vatNumber ?? null,
		logo: row?.logo ?? null,
	};
}

/** Use the same decoder as billing before accepting a logo into the shared letterhead. */
async function image(file: File) {
	try {
		if (file.size > 100000 || file.type !== "image/jpeg") throw new Error();
		const { PDFDocument } = await import("pdf-lib");
		const bytes = new Uint8Array(await file.arrayBuffer());
		const logo = await (await PDFDocument.create()).embedJpg(bytes);
		if (
			!logo.width ||
			!logo.height ||
			logo.width > 1600 ||
			logo.height > 1600 ||
			bytes.at(-2) !== 255 ||
			bytes.at(-1) !== 217
		)
			throw new Error();
		let binary = "";
		for (const byte of bytes) binary += String.fromCharCode(byte);
		return "data:image/jpeg;base64," + btoa(binary);
	} catch {
		throw new Refused({ path: ["logo"], message: m.settings_company_file() });
	}
}

export async function companyForEdit() {
	const { organizationId } = currentTenant();
	const versions = await versionsOf(db, "company", [organizationId]);
	return { ...(await letterhead()), version: versions.get(organizationId)! };
}
export async function updateCompany({
	version,
	logo,
	remove,
	...fields
}: Omit<Awaited<ReturnType<typeof letterhead>>, "logo"> & {
	version?: number;
	logo?: File;
	remove: boolean;
}) {
	const { organizationId, name } = currentTenant();
	const upload = logo?.size ? await image(logo) : undefined;
	await db.transaction(async (tx) => {
		await refuseIfChanged(tx, { type: "company", id: organizationId }, version ?? 0);
		const before = await letterhead(tx);
		const after = { ...fields, logo: upload ?? (remove ? null : before.logo) };
		await tx
			.insert(companyDetails)
			.values({ organizationId, ...after })
			.onConflictDoUpdate({ target: companyDetails.organizationId, set: after });
		await recordActivity(tx, {
			action: "updated",
			subject: { type: "company", id: organizationId, label: name },
			before: upload && before.logo ? undefined : { ...before, logo: !!before.logo },
			after: { ...after, logo: !!after.logo },
		});
	});
}
