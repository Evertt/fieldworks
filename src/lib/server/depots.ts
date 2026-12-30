import { visibleOrNone } from "#lib/server/access/index.ts";
import { editVersion } from "#lib/server/activity/version.ts";
import { idInTenant, inTenant } from "#lib/server/auth/index.ts";
import { db, type Runner, type Transaction } from "#lib/server/db/index.ts";
import { depot } from "#lib/server/db/schema.ts";
import { defineRemoval, nameTaken, orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";
import { saveAndLog } from "#lib/server/save.ts";

const depotFields = {
	id: depot.id,
	name: depot.name,
	address: depot.address,
	latitude: depot.latitude,
	longitude: depot.longitude,
};

/** Business bases shared by the office and field engineers of this organization. */
export async function readDepots(runner: Runner = db) {
	return runner
		.select(depotFields)
		.from(depot)
		.where(await visibleOrNone("depot"))
		.orderBy(depot.name);
}

/** In settings, read the edit version together with the pin it belongs to. */
export function depotSettings() {
	return db
		.select({ ...depotFields, version: editVersion("depot", depot.id) })
		.from(depot)
		.where(inTenant(depot))
		.orderBy(depot.name);
}

async function findDepot(tx: Transaction, id: number) {
	const [row] = await tx.select().from(depot).where(idInTenant(depot, id));
	return row;
}

export function saveDepot(
	id: number | null,
	version: number,
	values: Pick<typeof depot.$inferInsert, "name" | "address" | "latitude" | "longitude">,
) {
	return db.transaction(async (tx) => {
		const before =
			id === null ? null : orNotFound(await findDepot(tx, id), m.common_error_not_found());
		const taken = await nameTaken(tx, depot, values.name, { except: id ?? undefined });
		if (taken)
			throw new Refused({
				path: ["name"],
				message: m.settings_depot_name_taken({ name: taken.name }),
			});
		await saveAndLog(tx, depot, { type: "depot", before, values, version, label: values.name });
	});
}

export const removeDepot = defineRemoval({
	table: depot,
	find: findDepot,
	notFound: m.common_error_not_found,
	subject: ({ id, name }) => ({ type: "depot", id, label: name }),
});
