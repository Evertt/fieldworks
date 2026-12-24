import { expect, test, vi } from "vite-plus/test";

// Modules of its own: `time-zone.ts` sets where the zone comes from once, when it's imported, and
// other specs that share a worker set it too.
vi.resetModules();
const { getTimeZone, runtimeTimeZone } = await import("#lib/dates.ts");
const { handleTimeZone, inServerZone } = await import("#lib/server/time-zone.ts");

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
