import { describe, expect, test } from "vite-plus/test";

import { respondBefore, urgencyOf } from "#lib/orders/server/triage.ts";

describe("the dispatch assistant's keyword rules", () => {
	test("an unsafe dock is urgent, a fault high, a scratch low, anything else normal", () => {
		expect(urgencyOf("Noodstop schakelkast dock 4 reageert niet")).toEqual({
			priority: "urgent",
			word: "noodstop",
		});
		expect(urgencyOf("Wheel-Lok geeft een foutmelding").priority).toBe("high");
		expect(urgencyOf("Kras op de deur van de kast").priority).toBe("low");
		expect(urgencyOf("Graag even langskomen")).toEqual({ priority: "normal", word: null });
	});

	test("the most urgent word wins, whatever its case", () => {
		expect(urgencyOf("LEKKAGE en daarna KORTSLUITING").priority).toBe("urgent");
	});

	test("the response time is 4 hours, 24 hours, 5 days or 14 days", () => {
		const reported = Temporal.Instant.from("2026-12-10T09:00:00Z");
		expect(respondBefore(reported, "urgent").toString()).toBe("2026-12-10T13:00:00Z");
		expect(respondBefore(reported, "high").toString()).toBe("2026-12-11T09:00:00Z");
		expect(respondBefore(reported, "normal").toString()).toBe("2026-12-15T09:00:00Z");
		expect(respondBefore(reported, "low").toString()).toBe("2026-12-24T09:00:00Z");
	});
});
