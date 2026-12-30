import { sql } from "drizzle-orm";

import { currentTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import {
	workDraftPilotEvent as events,
	workDraftPilotUsage as usage,
} from "#lib/server/db/schema.ts";

type Outcome = "offered" | "withheld" | "limited" | "failed" | "discarded";

// SQLite integer columns also accept text. Check the provider’s counts before storing either.
const count = (value: number) => Number.isSafeInteger(value) && value >= 0;

/** A timeout can count as a provider request without reporting any token usage. */
export async function recordPilotOutcome(
	outcome: Outcome,
	tokens?: { inputTokens: number; outputTokens: number },
	started = !!tokens,
) {
	const { organizationId } = currentTenant();
	const requests = started ? 1 : 0;
	const valid = tokens && count(tokens.inputTokens) && count(tokens.outputTokens);
	const metered = valid ? 1 : 0;
	const inputTokens = valid ? tokens.inputTokens : 0;
	const outputTokens = valid ? tokens.outputTokens : 0;
	try {
		await db
			.insert(usage)
			.values({ organizationId, [outcome]: 1, requests, metered, inputTokens, outputTokens })
			.onConflictDoUpdate({
				target: usage.organizationId,
				set: {
					[outcome]: sql`${usage[outcome]} + 1`,
					requests: sql`${usage.requests} + ${requests}`,
					metered: sql`${usage.metered} + ${metered}`,
					inputTokens: sql`${usage.inputTokens} + ${inputTokens}`,
					outputTokens: sql`${usage.outputTokens} + ${outputTokens}`,
				},
			});
	} catch {
		// Metrics are optional. Keep the report editable even when this write fails.
	}
}

type PilotEvent = Pick<typeof events.$inferInsert, "event" | "mode" | "seconds">;

export async function recordPilotEvent({ event, mode, seconds }: PilotEvent) {
	const { organizationId } = currentTenant();
	try {
		await db
			.insert(events)
			.values({ organizationId, event, mode, seconds })
			.onConflictDoUpdate({
				target: [events.organizationId, events.event, events.mode, events.seconds],
				set: { total: sql`${events.total} + 1` },
			});
	} catch {
		// A successful save stays successful even when its timing can't be recorded.
	}
}
