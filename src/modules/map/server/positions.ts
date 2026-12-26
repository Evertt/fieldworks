/**
 * Where the engineers last were. They choose themselves whether the office sees it, and it's one
 * place per engineer: a new one replaces the last, and a day later it's gone. It isn't logged, as the
 * log would keep the trail this doesn't.
 */
import { and, asc, eq, gte, lt } from "drizzle-orm";

import { currentTenant, engineersOwn, inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { announceChange } from "#lib/server/changes.ts";
import { db } from "#lib/server/db/index.ts";
import { engineer } from "#lib/server/db/schema.ts";
import { afterCommit } from "#lib/server/db/serialize.ts";

import type { Place } from "../place.ts";
import { engineerPosition } from "./schema.ts";

/** How long the office sees where someone was. */
const KEPT = { hours: 24 };

const oldest = () => Temporal.Now.instant().subtract(KEPT);

/** The active engineers who share where they are and opened their work in the last day. */
export async function positions() {
	const found = await db
		.select({
			id: engineer.id,
			name: engineer.name,
			latitude: engineerPosition.latitude,
			longitude: engineerPosition.longitude,
			at: engineerPosition.at,
		})
		.from(engineerPosition)
		.innerJoin(...tenantJoin(engineer, engineerPosition.engineerId))
		.where(
			and(
				inTenant(engineerPosition),
				eq(engineerPosition.shares, true),
				gte(engineerPosition.at, oldest()),
				eq(engineer.active, true),
			),
		)
		.orderBy(asc(engineer.name));
	return found.flatMap(({ id, name, latitude, longitude, at }) =>
		latitude === null || longitude === null || at === null
			? []
			: [{ id, name, at, place: { latitude, longitude } }],
	);
}

/**
 * What the signed-in engineer answered: whether they share (`null` before they have), and when a
 * place last came in.
 */
export async function ownSharing() {
	const [own] = await db
		.select({ shares: engineerPosition.shares, at: engineerPosition.at })
		.from(engineerPosition)
		.where(and(inTenant(engineerPosition), await engineersOwn(engineerPosition.engineerId)));
	return own ?? { shares: null, at: null };
}

/** Keeps where the signed-in engineer is, or with `null` that they don't share it. */
export async function keepPosition(place: Place | null) {
	const { organizationId } = currentTenant();
	const mine = await engineersOwn(engineer.id);
	await db.transaction(async (tx) => {
		const [self] = await tx
			.select({ id: engineer.id })
			.from(engineer)
			.where(and(inTenant(engineer), mine));
		const answer = {
			shares: place !== null,
			latitude: place?.latitude ?? null,
			longitude: place?.longitude ?? null,
			at: place && Temporal.Now.instant(),
		};
		await tx
			.insert(engineerPosition)
			.values({ organizationId, engineerId: self.id, ...answer })
			.onConflictDoUpdate({
				target: [engineerPosition.organizationId, engineerPosition.engineerId],
				set: answer,
			});
		afterCommit(() => announceChange(organizationId, "engineer_position", { action: "updated" }));
	});
}

/** Forgets the places of more than a day ago, but not who shares; answers how many. */
export async function forgetOldPositions() {
	const forgotten = await db
		.update(engineerPosition)
		.set({ latitude: null, longitude: null, at: null })
		.where(and(inTenant(engineerPosition), lt(engineerPosition.at, oldest())))
		.returning({ id: engineerPosition.engineerId });
	return forgotten.length;
}
