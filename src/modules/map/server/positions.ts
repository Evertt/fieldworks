/**
 * Where the engineers last were. They choose themselves whether the office sees it, and it's one
 * place per engineer: a new one replaces the last, and a day later nobody sees it. It isn't logged, as
 * the log would keep the trail this doesn't, and no client keeps it (`neverKept`, `#lib/never-kept.ts`).
 */
import { and, asc, eq, gte, lt } from "drizzle-orm";

import {
	currentTenant,
	engineersAccount,
	engineersOwn,
	inTenant,
	tenantJoin,
} from "#lib/server/auth/index.ts";
import { announceChange } from "#lib/server/changes.ts";
import { db } from "#lib/server/db/index.ts";
import { engineer } from "#lib/server/db/schema.ts";
import { afterCommit } from "#lib/server/db/serialize.ts";

import { type Place, SEEN_FOR } from "../place.ts";
import { engineerPosition } from "./schema.ts";

const oldest = () => Temporal.Now.instant().subtract(SEEN_FOR);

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
				// Not what someone who had the account before said.
				engineersAccount(engineerPosition.userId),
			),
		)
		.orderBy(asc(engineer.name));
	return found.flatMap(({ id, name, latitude, longitude, at }) =>
		latitude === null || longitude === null || at === null
			? []
			: [{ id, name, at, place: { latitude, longitude } }],
	);
}

/** The signed-in engineer's own answer: not that of someone who had their account before. */
const own = async () =>
	and(
		inTenant(engineerPosition),
		await engineersOwn(engineerPosition.engineerId),
		eq(engineerPosition.userId, currentTenant().user.id),
	);

const announce = (organizationId: string) =>
	afterCommit(() => announceChange(organizationId, "engineer_position", { action: "updated" }));

/** The columns of a place that came in now, or of none. */
const placed = (place: Place | null) => ({
	latitude: place?.latitude ?? null,
	longitude: place?.longitude ?? null,
	at: place && Temporal.Now.instant(),
});

/**
 * What the signed-in engineer answered: whether they share (`null` before they have), and when a
 * place last came in.
 */
export async function ownSharing() {
	const [answer] = await db
		.select({ shares: engineerPosition.shares, at: engineerPosition.at })
		.from(engineerPosition)
		.where(await own());
	return answer ?? { shares: null, at: null };
}

/** The signed-in engineer's own choice: they share, from where they are now, or with `null` don't. */
export async function chooseSharing(place: Place | null) {
	const { organizationId, user } = currentTenant();
	const mine = await engineersOwn(engineer.id);
	await db.transaction(async (tx) => {
		const [self] = await tx
			.select({ id: engineer.id })
			.from(engineer)
			.where(and(inTenant(engineer), mine));
		const answer = { userId: user.id, shares: place !== null, ...placed(place) };
		await tx
			.insert(engineerPosition)
			.values({ organizationId, engineerId: self.id, ...answer })
			.onConflictDoUpdate({
				target: [engineerPosition.organizationId, engineerPosition.engineerId],
				set: answer,
			});
		announce(organizationId);
	});
}

/**
 * Keeps where the signed-in engineer is, if they share it: a place that comes in late, or from
 * another device they stopped on this one, never starts it again.
 */
export async function keepPosition(place: Place) {
	const where = and(await own(), eq(engineerPosition.shares, true));
	await db.transaction(async (tx) => {
		const kept = await tx
			.update(engineerPosition)
			.set(placed(place))
			.where(where)
			.returning({ id: engineerPosition.engineerId });
		if (kept.length) announce(currentTenant().organizationId);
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
