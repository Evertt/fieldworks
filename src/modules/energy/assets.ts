/**
 * The asset register's rules (the SHLTR handbook's "veilige afstandsbediening"), pure and
 * isomorphic: whether a demo command to an asset may go out, and what it changes. A command is
 * refused for an asset whose meter is offline, one that is monitored only, a value outside its
 * allowed range or off its step, and one that changes nothing; the server checks it again
 * (`server/assets.ts`), the page asks before it sends.
 */
import type { AssetControl } from "./model.ts";

/** The part of an asset a command is checked against. */
export interface Controllable {
	control: AssetControl;
	online: boolean;
	setpoint: number | null;
	setpointMin: number | null;
	setpointMax: number | null;
	on: boolean;
}

/** The seed of the assets' simulated power (`assetPowerKw()`): the same readings on every page. */
export const ASSET_SEED = 20261210;

/** A setpoint's step: half a degree. */
export const SETPOINT_STEP = 0.5;

/** Why a command is refused. */
export type AssetRefusal = "offline" | "monitor_only" | "out_of_range" | "unchanged";

/** What a command asks: a setpoint, or on (1) / off (0) for a switch. */
export const currentValue = (asset: Controllable) =>
	asset.control === "switch" ? (asset.on ? 1 : 0) : (asset.setpoint ?? 0);

/** Why the command `value` to `asset` is refused, or null if it may go out. */
export function commandRefusal(asset: Controllable, value: number): AssetRefusal | null {
	if (asset.control === "none") return "monitor_only";
	if (!asset.online) return "offline";
	if (!Number.isFinite(value)) return "out_of_range";
	if (asset.control === "switch") {
		if (value !== 0 && value !== 1) return "out_of_range";
	} else {
		const min = asset.setpointMin ?? -Infinity;
		const max = asset.setpointMax ?? Infinity;
		const steps = value / SETPOINT_STEP;
		if (value < min || value > max || Math.abs(steps - Math.round(steps)) > 1e-9) {
			return "out_of_range";
		}
	}
	if (value === currentValue(asset)) return "unchanged";
	return null;
}

/** The columns a command sets: the setpoint, or whether it's on. */
export const commandChange = (asset: Controllable, value: number) =>
	asset.control === "switch" ? { on: value === 1 } : { setpoint: value };
