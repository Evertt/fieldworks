/**
 * The asset register's demo control (`assets.ts`) and the assets' simulated power
 * (`simulation.ts`): a command is refused for an asset that's offline or monitored only, or a value
 * outside its range or off its step; the power follows the state, and an offline meter reads none.
 */
import { describe, expect, test } from "vite-plus/test";

import { ASSET_SEED, commandChange, commandRefusal } from "#modules/energy/assets.ts";
import { assetPowerKw, assetSeries, type SimulatedAsset } from "#modules/energy/simulation.ts";

const heating: SimulatedAsset = {
	id: 1,
	category: "heating",
	ratedKw: 6,
	control: "setpoint",
	online: true,
	on: true,
	setpoint: 21,
	setpointMin: 16,
	setpointMax: 24,
};
const lighting: SimulatedAsset = {
	...heating,
	id: 2,
	category: "lighting",
	control: "switch",
	setpoint: null,
	setpointMin: null,
	setpointMax: null,
};
const timeZone = "Europe/Amsterdam";
const at = Temporal.ZonedDateTime.from("2026-10-14T10:05[Europe/Amsterdam]").toInstant();
const options = { timeZone, seed: ASSET_SEED };

describe("commandRefusal", () => {
	test("lets a setpoint within the range and on its step go out", () => {
		expect(commandRefusal(heating, 19.5)).toBeNull();
		expect(commandChange(heating, 19.5)).toEqual({ setpoint: 19.5 });
	});

	test("refuses a value outside the range, off the step, or unchanged", () => {
		expect(commandRefusal(heating, 25)).toBe("out_of_range");
		expect(commandRefusal(heating, 19.3)).toBe("out_of_range");
		expect(commandRefusal(heating, Number.NaN)).toBe("out_of_range");
		expect(commandRefusal(heating, 21)).toBe("unchanged");
	});

	test("refuses an offline asset and one that's monitored only", () => {
		expect(commandRefusal({ ...heating, online: false }, 19)).toBe("offline");
		expect(commandRefusal({ ...heating, control: "none" }, 19)).toBe("monitor_only");
	});

	test("switches on and off only", () => {
		expect(commandRefusal(lighting, 0)).toBeNull();
		expect(commandChange(lighting, 0)).toEqual({ on: false });
		expect(commandRefusal(lighting, 0.5)).toBe("out_of_range");
		expect(commandRefusal(lighting, 1)).toBe("unchanged");
	});
});

describe("assetPowerKw", () => {
	test("is the same for the same moment, and none while offline", () => {
		expect(assetPowerKw(heating, at, options)).toBe(assetPowerKw(heating, at, options));
		expect(assetPowerKw({ ...heating, online: false }, at, options)).toBeNull();
	});

	test("follows the state: off draws nothing, a higher setpoint more heat", () => {
		expect(assetPowerKw({ ...lighting, on: false }, at, options)).toBe(0);
		const warmer = assetPowerKw({ ...heating, setpoint: 23 }, at, options)!;
		const cooler = assetPowerKw({ ...heating, setpoint: 18 }, at, options)!;
		expect(warmer).toBeGreaterThan(cooler);
	});

	test("gives 24 hours against yesterday, today's up to now", () => {
		const series = assetSeries(heating, at, { ...options, range: "day" });
		expect(series.current).toHaveLength(24);
		expect(series.current[9]).toBeGreaterThan(0);
		expect(series.current[11]).toBe(0);
		expect(series.previous[23]).toBeGreaterThan(0);
		expect(assetSeries(heating, at, { ...options, range: "week" }).current).toHaveLength(7);
	});
});
