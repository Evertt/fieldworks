import { afterEach, expect, test, vi } from "vite-plus/test";

import { locationPermission } from "#lib/location-permission.ts";
import { whereabouts } from "#modules/map/share/location.ts";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("#lib/location-permission.ts", () => ({ locationPermission: vi.fn() }));

const permission = vi.mocked(locationPermission);
afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetAllMocks();
});

test("Map respects refusal and approximate access without a second Android permission prompt", async () => {
	const read = vi.fn();
	vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: read } });
	permission.mockResolvedValueOnce("denied").mockRejectedValueOnce(new Error("unavailable"));
	expect(await whereabouts()).toBeNull();
	expect(await whereabouts()).toBeNull();
	expect(invoke).not.toHaveBeenCalled();

	const area = { latitude: 52.1, longitude: 5.2 };
	permission.mockResolvedValue("approximate");
	invoke.mockResolvedValueOnce(area).mockRejectedValueOnce(new Error("unavailable"));
	expect(await whereabouts()).toEqual(area);
	expect(invoke).toHaveBeenCalledWith("approximate_position");
	expect(await whereabouts()).toBeNull();
	expect(read).not.toHaveBeenCalled();
});

test("Map still uses the normal one-shot reading on a precise grant or outside Android", async () => {
	const coords = { latitude: 52.123, longitude: 5.234 };
	const read = vi.fn((success) => success({ coords }));
	vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: read } });
	permission.mockResolvedValueOnce("precise").mockReturnValueOnce(undefined);
	expect(await whereabouts()).toEqual(coords);
	const web = whereabouts();
	expect(read).toHaveBeenCalledTimes(2);
	expect(await web).toEqual(coords);
	expect(invoke).not.toHaveBeenCalled();
});
