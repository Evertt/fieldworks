import { currentDay, isDay } from "#lib/dates.ts";

import type { getWeek } from "./workforce.remote.ts";
export type Sheet = Awaited<ReturnType<typeof getWeek>>;
export type Worker = Sheet["team"][number];
export type Entry = Worker["days"][number]["entries"][number];
export const selectedDay = (value: string | null) =>
	isDay(value) ? Temporal.PlainDate.from(value) : currentDay();

/** Keep spreadsheet formulas inert even with a leading space or control character. */
function cell(value: string | number) {
	if (typeof value === "number") return String(value);
	const safe = /^\s*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
	return '"' + safe.replaceAll('"', '""') + '"';
}
export function csv(sheet: Sheet) {
	const header = [
		m.workforce_engineer(),
		...(sheet.team[0]?.days.map((day) => day.date.toString()) ?? []),
		m.workforce_work(),
		m.workforce_travel(),
		m.workforce_km(),
		...(sheet.details ? [m.workforce_credit()] : []),
		m.workforce_total(),
		m.workforce_contract(),
		m.workforce_diff(),
	];
	const rows = sheet.team.map((worker) => {
		const sum = (field: "work" | "travel" | "distance" | "absence") =>
			worker.days.reduce((n, day) => n + day[field], 0);
		return [
			worker.name,
			...worker.days.map((day) => day.total),
			sum("work"),
			sum("travel"),
			sum("distance"),
			...(sheet.details ? [sum("absence")] : []),
			worker.total,
			worker.target,
			worker.difference,
		];
	});
	return "\uFEFF" + [header, ...rows].map((row) => row.map(cell).join(",")).join("\r\n");
}
