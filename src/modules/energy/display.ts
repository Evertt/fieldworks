/**
 * How the energy module shows its figures: kW, kWh, € and kg, a change against the previous
 * period, a tone's badge and colour, and an alert's recommendation (§2.5's texts, in the reader's
 * language) and what it measured. Isomorphic.
 */
import { type BadgeDisplay, formatNumber, numberFormatter } from "#lib/i18n/index.ts";

import type { AssetRefusal } from "./assets.ts";
import { energyLabels } from "./labels.ts";
import type {
	AlertMetric,
	AssetControl,
	AssetMedium,
	DoorKind,
	ThresholdState,
	ZoneTone,
} from "./model.ts";

const oneDecimal = numberFormatter({ maximumFractionDigits: 1 });
const twoDecimals = numberFormatter({ minimumFractionDigits: 2, maximumFractionDigits: 2 });
const whole = numberFormatter({ maximumFractionDigits: 0 });
const precise = numberFormatter({ maximumFractionDigits: 3 });
const signed = numberFormatter({ maximumFractionDigits: 1, signDisplay: "exceptZero" });

/** Power: one decimal under 100 kW, whole above, e.g. `186.4 kW`, `1,204 kW`. */
export const formatKw = (kw: number) => `${kw < 100 ? oneDecimal(kw) : whole(kw)} kW`;

/** Energy, e.g. `1,482 kWh`, `12.4 kWh`. */
export const formatKwh = (kwh: number) => `${kwh < 100 ? oneDecimal(kwh) : whole(kwh)} kWh`;

/** CO₂, in kg or, from a tonne, t: `556 kg`, `1.4 t`. */
export const formatCo2 = (kg: number) =>
	kg >= 1000 ? `${oneDecimal(kg / 1000)} t` : `${whole(kg)} kg`;

/** A change in percent with its sign, e.g. `+12.8%`, `−7.2%`; a dash without one. */
export const formatChange = (change: number | null) =>
	change === null ? "—" : `${signed(change)}%`;

/** A factor or tariff as it's set, e.g. `0.375`. */
export const formatFactor = (value: number) => precise(value);

/** Minutes, whole: `14 min`. */
export const formatMinutes = (minutes: number) => `${whole(Math.floor(minutes))} min`;

/**
 * A change's colour: less is good (green), more is bad (rose), as §2.5 shows consumption
 * (`invert`); within half a percent, neither.
 */
export function changeClass(change: number | null) {
	if (change === null || Math.abs(change) < 0.5) return "text-muted-foreground";
	return change < 0 ? "text-success" : "text-destructive";
}

/** A zone's tone as a badge. */
export const zoneToneDisplay = energyLabels.withLabels("zoneTone", {
	nominal: { tone: "success" },
	elevated: { tone: "warning" },
	peak: { tone: "danger" },
	offline: { tone: "neutral" },
} satisfies Record<ZoneTone, BadgeDisplay>);

/** A zone's tone as the border of its block on the floor plan. */
export const toneBorders: Record<ZoneTone, string> = {
	nominal: "border-success",
	elevated: "border-warning",
	peak: "border-destructive",
	offline: "border-slate-300 dark:border-slate-600",
};

/** A zone's tone as a bar or dot. */
export const toneColours: Record<ZoneTone, string> = {
	nominal: "bg-success",
	elevated: "bg-warning",
	peak: "bg-destructive",
	offline: "bg-muted-foreground/40",
};

/** A zone's state against its thresholds as a badge. */
export const thresholdStateDisplay = energyLabels.withLabels("thresholdState", {
	active: { tone: "danger" },
	near: { tone: "warning" },
	normal: { tone: "success" },
	off: { tone: "neutral" },
} satisfies Record<ThresholdState, BadgeDisplay>);

/** What an alert is about, for its recommendation and detail. */
interface AlertSubject {
	metric: AlertMetric;
	measured: number;
	threshold: number;
	zoneName: string;
	door: { name: string; kind: DoorKind; lossKw: number } | null;
}

/** §2.5's recommendation for an alert. */
export function recommendation(alert: AlertSubject) {
	const { door } = alert;
	if (alert.metric === "door" && door) {
		const kw = formatNumber(door.lossKw);
		return door.kind === "sectional"
			? m.energy_advice_sectional({ name: door.name, kw })
			: m.energy_advice_cold({
					name: door.name,
					minutes: whole(Math.floor(alert.measured)),
					kw,
				});
	}
	return m.energy_advice_zone({ zone: alert.zoneName });
}

/** What an alert measured against what, e.g. `Sectionaaldeur Dock 05 (Expeditie & Docks) · Door 14 of 10 min open`. */
export function alertDetail(alert: AlertSubject) {
	const subject = alert.door ? `${alert.door.name} (${alert.zoneName})` : alert.zoneName;
	const values = {
		measured: whole(alert.measured),
		threshold: whole(alert.threshold),
	};
	const amounts =
		alert.metric === "door"
			? m.energy_detail_door(values)
			: alert.metric === "energy"
				? m.energy_detail_energy(values)
				: m.energy_detail_power(values);
	return `${subject} · ${energyLabels.label("alertMetric", alert.metric)} ${amounts}`;
}

// --- Assets -------------------------------------------------------------------------------------

/** Power of an asset, two decimals under 10 kW: `2.41 kW`, or `kW th.` for a heat meter's. */
export function formatAssetKw(kw: number, medium: AssetMedium) {
	const value = kw < 10 ? twoDecimals(kw) : oneDecimal(kw);
	return medium === "heat" ? m.energy_asset_kw_thermal({ value }) : `${value} kW`;
}

/** An asset's state as the control shows it: `21 °C`, or On / Off for a switch. */
export function formatAssetValue(
	asset: { control: AssetControl; setpointUnit: string | null },
	value: number,
) {
	if (asset.control === "switch") return value ? m.energy_asset_on() : m.energy_asset_off();
	return `${oneDecimal(value)}${asset.setpointUnit ? ` ${asset.setpointUnit}` : ""}`;
}

/** Why a demo command to an asset is refused, in the reader's language. */
export function refusalMessage(
	refusal: AssetRefusal,
	asset: { setpointMin: number | null; setpointMax: number | null; setpointUnit: string | null },
) {
	switch (refusal) {
		case "offline":
			return m.energy_asset_refused_offline();
		case "monitor_only":
			return m.energy_asset_refused_monitor_only();
		case "unchanged":
			return m.energy_asset_refused_unchanged();
		case "out_of_range":
			return m.energy_asset_refused_range({
				min: oneDecimal(asset.setpointMin ?? 0),
				max: oneDecimal(asset.setpointMax ?? 1),
				unit: asset.setpointUnit ?? "",
			});
	}
}
