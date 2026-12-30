import { expect, test } from "vite-plus/test";

import {
	recordPilotEvent,
	recordPilotOutcome,
} from "#lib/orders/server/work-draft/pilot-metrics.ts";
import {
	as,
	north,
	organizationId,
	rows,
	shltr,
	south,
	value,
} from "#unit/lib/server/harness/index.ts";

const usage = "select * from work_draft_pilot_usage where organization_id = ?";

test("each tenant counts outcomes, including unmetered attempts and local refusals", async () => {
	await as(north.engineer, async () => {
		await Promise.all([
			recordPilotOutcome("failed", undefined, true),
			recordPilotOutcome("failed", { inputTokens: -1, outputTokens: 10 }),
			recordPilotOutcome("failed", { inputTokens: 1.5, outputTokens: 1 }),
			recordPilotOutcome("failed", { inputTokens: 2, outputTokens: Number.MAX_SAFE_INTEGER + 1 }),
			recordPilotOutcome("failed", {
				inputTokens: 1,
				outputTokens: "private" as unknown as number,
			}),
			recordPilotOutcome("offered", { inputTokens: 10, outputTokens: 9 }),
			recordPilotOutcome("withheld"),
			recordPilotOutcome("limited"),
			recordPilotOutcome("discarded", { inputTokens: 2, outputTokens: 3 }),
			recordPilotOutcome("withheld"),
		]);
	});
	await as(south.engineer, () => recordPilotOutcome("withheld"));
	expect(await rows(usage, [organizationId("north")])).toEqual([
		{
			organization_id: organizationId("north"),
			requests: 7,
			metered: 2,
			input_tokens: 12,
			output_tokens: 12,
			offered: 1,
			withheld: 2,
			limited: 1,
			failed: 5,
			discarded: 1,
		},
	]);
	expect(await rows(usage, [organizationId("south")])).toMatchObject([
		{ requests: 0, metered: 0, withheld: 1, offered: 0 },
	]);
});

test("elapsed seconds are grouped by tenant, event and how the report was saved", async () => {
	const saved = { event: "saved", mode: "manual", seconds: 12 } as const;
	await as(north.engineer, async () => {
		await recordPilotEvent(saved);
		await recordPilotEvent(saved);
		await recordPilotEvent({ ...saved, seconds: 13 });
		await recordPilotEvent({ ...saved, mode: "edited" });
		await recordPilotEvent({ ...saved, mode: "assisted", event: "applied" });
		await recordPilotEvent({ ...saved, mode: "fallback", event: "dismissed" });
		await recordPilotEvent({ ...saved, mode: "fallback" });
	});
	await as(south.engineer, () => recordPilotEvent(saved));
	const events =
		"select event, mode, seconds, total from work_draft_pilot_event where organization_id = ? order by event, mode, seconds";
	expect(await rows(events, [organizationId("north")])).toEqual([
		{ event: "applied", mode: "assisted", seconds: 12, total: 1 },
		{ event: "dismissed", mode: "fallback", seconds: 12, total: 1 },
		{ event: "saved", mode: "edited", seconds: 12, total: 1 },
		{ event: "saved", mode: "fallback", seconds: 12, total: 1 },
		{ event: "saved", mode: "manual", seconds: 12, total: 2 },
		{ event: "saved", mode: "manual", seconds: 13, total: 1 },
	]);
	expect(await rows(events, [organizationId("south")])).toEqual([{ ...saved, total: 1 }]);
});

test("failed metrics writes do not interrupt reporting", async () => {
	await as(shltr.engineer, async () => {
		await rows("pragma query_only = on");
		try {
			await recordPilotOutcome("failed");
			await recordPilotEvent({ event: "saved", mode: "manual", seconds: 5 });
		} finally {
			await rows("pragma query_only = off");
		}
		expect(await value(usage, [organizationId("shltr")])).toBeUndefined();
	});
});
