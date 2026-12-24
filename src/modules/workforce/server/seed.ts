import { and, eq, asc } from "drizzle-orm";

import { insertRows } from "#lib/server/db/parameters.ts";
import { engineer } from "#lib/server/db/schema.ts";
import { today } from "#lib/server/db/seed/clock.ts";
import { defineSeed } from "#lib/server/db/seed/module-seed.ts";
import { toDay, toMoment } from "#lib/server/db/seed/temporal.ts";

import { workforceAbsence, workforceTime, workforceOption, workforceContract } from "./schema.ts";

export default defineSeed({
	async run({ tx, tenants, log }) {
		const day = toDay(today),
			monday = day.subtract({ days: day.dayOfWeek - 1 });
		for (const { id: organizationId } of tenants) {
			const workers = await tx
				.select()
				.from(engineer)
				.where(and(eq(engineer.organizationId, organizationId), eq(engineer.active, true)))
				.orderBy(asc(engineer.id));
			const [project, holiday] = await tx
				.insert(workforceOption)
				.values([
					{ organizationId, name: "Werkplaats", leave: false },
					{ organizationId, name: "Vakantie", leave: true, paid: true, approval: true },
					{ organizationId, name: "Scholing", leave: false },
					{ organizationId, name: "Onbetaald verlof", leave: true, approval: true },
					{ organizationId, name: "Bijzonder verlof", leave: true, paid: true },
				])
				.returning();
			await insertRows(
				tx,
				workforceContract,
				workers.map(({ id: engineerId }, i) => ({
					organizationId,
					engineerId,
					year: day.year,
					weekly: i % 4 === 2 ? 1920 : 2400,
					allowance: i % 4 === 2 ? 9600 : 12000,
				})),
			);
			await insertRows(
				tx,
				workforceTime,
				workers.slice(0, 6).map(({ id: engineerId }, i) => ({
					organizationId,
					engineerId,
					day: monday,
					projectId: project.id,
					start: "08:00",
					end: "09:30",
					minutes: 90,
					travel: i % 2 ? 20 : 0,
					distance: i % 2 ? 12 : 0,
					description: "Bus aanvullen en gereedschap controleren",
				})),
			);
			for (const [i, worker] of workers.slice(0, 3).entries()) {
				const start = i === 2 ? day : monday.add({ days: i ? 4 : 7 });
				const [row] = await tx
					.insert(workforceAbsence)
					.values({
						organizationId,
						engineerId: worker.id,
						start,
						end: i === 2 ? null : start,
						typeId: i === 2 ? null : holiday.id,
						minutes: i === 1 ? 150 : null,
						paid: true,
						state: i === 0 ? "pending" : "approved",
					})
					.returning();
				log([
					{
						organizationId,
						subjectType: "workforce_absence",
						subjectId: String(row.id),
						subjectLabel: worker.name,
						action: "created",
						userName: "",
						createdAt: toMoment(today),
						note: i === 2 ? "Ziek" : holiday.name,
					},
				]);
			}
		}
	},
});
