import { test, expect } from "vite-plus/test";

import { getTimeZone, runtimeTimeZone } from "#lib/dates.ts";
import { handleTimeZone, inServerZone } from "#lib/server/time-zone.ts";
test("system work uses the cron zone across awaits and restores the browser's zone", async () => {
	const zone = runtimeTimeZone === "Pacific/Kiritimati" ? "Pacific/Honolulu" : "Pacific/Kiritimati";
	await handleTimeZone({
		event: { cookies: { get: () => zone } } as never,
		resolve: async () => {
			expect(getTimeZone()).toBe(zone);
			await inServerZone(async () => {
				await Promise.resolve();
				expect(getTimeZone()).toBe(runtimeTimeZone);
			});
			expect(getTimeZone()).toBe(zone);
			return new Response();
		},
	});
});
