import { and, asc, eq, getTableColumns, gte, isNull, lte, or, sql } from "drizzle-orm";

import { mondayOf } from "#lib/dates.ts";
import { formatMinutes } from "#lib/i18n/index.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import { viewerAs, type Viewer } from "#lib/server/access/viewer.ts";
import { editVersion } from "#lib/server/activity/version.ts";
import { inTenant } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { engineer } from "#lib/server/db/schema.ts";

import { defaults } from "../leave.ts";
import { compare, absence, covers } from "../model.ts";
import {
	workforceAbsence as away,
	workforceContract as contract,
	workforceOption as option,
} from "./schema.ts";

/**
 * Who is away in the range, and why where the viewer may read that. Where they may not, it is one
 * answer per engineer and day: neither the kind nor when it began or ends can be told from it.
 */
export async function planning({
	tx,
	start,
	end,
}: {
	tx?: Transaction;
	start: Temporal.PlainDate;
	end: Temporal.PlainDate;
}) {
	const rows = await (tx ?? db)
		.select({
			engineerId: away.engineerId,
			start: away.start,
			end: away.end,
			typeId: away.typeId,
			minutes: away.minutes,
			readable: sql`${await visibleOrNone("workforce_absence")}`.mapWith(Boolean),
		})
		.from(away)
		.where(
			and(
				inTenant(away),
				eq(away.state, "approved"),
				lte(away.start, end),
				or(isNull(away.end), gte(away.end, start)),
			),
		);
	const current = rows
		.map((row) => absence(row))
		.filter((row) => !row.lastDay || compare(row.lastDay, start) >= 0);
	const [known, withheld] = [
		current.filter((row) => row.readable),
		current.filter((row) => !row.readable),
	];
	const range = Array.from({ length: start.until(end).days + 1 }, (_, i) => start.add({ days: i }));
	return [
		...known.map((row) => ({
			engineerId: row.engineerId,
			start: row.start,
			end: row.lastDay,
			label:
				row.kind === "sickness"
					? m.workforce_sick()
					: row.minutes && row.start.equals(row.lastDay)
						? m.workforce_partial({ time: formatMinutes(row.minutes) })
						: m.workforce_leave(),
		})),
		...range.flatMap((day) =>
			[...new Set(withheld.filter((row) => covers(row, day)).map((row) => row.engineerId))].map(
				(engineerId) => ({ engineerId, start: day, end: day, label: null }),
			),
		),
	];
}
export const options = (tx?: Transaction) =>
	(tx ?? db)
		.select({ ...getTableColumns(option), version: editVersion("workforce_option", option.id) })
		.from(option)
		.where(inTenant(option))
		.orderBy(asc(option.name));
export type SheetViewer = Extract<Viewer, { audience: "office" | "engineer" }>;
export async function roster(viewer: SheetViewer, year: number, tx?: Transaction) {
	const [workers, terms] = await Promise.all([
		(tx ?? db)
			.select({ id: engineer.id, name: engineer.name, active: engineer.active })
			.from(engineer)
			.where(and(inTenant(engineer), await visibleOrNone("engineer", "read", viewer)))
			.orderBy(asc(engineer.name)),
		(tx ?? db)
			.select({
				...getTableColumns(contract),
				version: editVersion("workforce_contract", contract.id),
			})
			.from(contract)
			.where(and(inTenant(contract), await visibleOrNone("workforce_contract", "read", viewer))),
	]);
	const byWorker = Map.groupBy(terms, (row) => row.engineerId);
	return workers.map((worker) => {
		const years = new Map(byWorker.get(worker.id)?.map((term) => [term.year, term]));
		const { weekly, allowance } = years.get(year) ?? defaults;
		return {
			worker: { ...worker, weekly, allowance, version: years.get(year)?.version ?? 0 },
			weeklyIn: (y: number) => years.get(y)?.weekly ?? defaults.weekly,
		};
	});
}
export async function settings(year: number) {
	const workers = await roster(await viewerAs("office"), year);
	return { options: await options(), workers: workers.map(({ worker }) => worker) };
}

export function week(day: Temporal.PlainDate) {
	const start = mondayOf(day);
	return { start, end: start.add({ days: 6 }), year: day.year, kind: "week" as const };
}
export function month(day: Temporal.PlainDate) {
	return {
		start: day.with({ day: 1 }),
		end: day.with({ day: day.daysInMonth }),
		year: day.year,
		kind: "month" as const,
	};
}
export type Period = ReturnType<typeof week | typeof month>;
