import { startOfDay } from "#lib/dates.ts";
import type { Transaction } from "#lib/server/db/index.ts";

import { appointment, jobEnd, JOB_HOURS } from "../appointment.ts";
import { engineerAvailability } from "./availability.ts";

const DAY_START = 8;
const DAY_END = 17;

export async function bookings(
	start: Temporal.PlainDate,
	end: Temporal.PlainDate,
	engineerIds: number[],
	tx?: Transaction,
) {
	const check = await engineerAvailability({
		from: startOfDay(start),
		until: startOfDay(end.add({ days: 1 })),
		engineerIds,
		tx,
	});
	return (worker: number, day: Temporal.PlainDate, now: Temporal.Instant) => {
		const { jobs, absent } = check(worker, startOfDay(day), startOfDay(day.add({ days: 1 })));
		const times: string[] = [];
		if (absent) return { times, jobs };
		for (let minutes = DAY_START * 60; minutes <= (DAY_END - JOB_HOURS) * 60; minutes += 30) {
			const plainTime = Temporal.PlainTime.from({
				hour: Math.floor(minutes / 60),
				minute: minutes % 60,
			});
			const at = appointment(day, plainTime);
			if (at.epochMilliseconds <= now.epochMilliseconds) continue;
			if (check(worker, at, jobEnd(at)).busy) continue;
			times.push(plainTime.toString({ smallestUnit: "minute" }));
		}
		return { times, jobs };
	};
}
