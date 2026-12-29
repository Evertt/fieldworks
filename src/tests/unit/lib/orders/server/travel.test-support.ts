import { expect } from "vite-plus/test";

import { getOrder, saveOrderTime } from "#lib/orders/remotes.ts";
import { as, data, north, submit, value } from "#unit/lib/server/harness/index.ts";

/** The two visits in docs/plans/field-assistance.md, saved through the engineer's form. */
export async function saveTravelDay(day: string, split = false) {
	const id = await value<number>(
		`select e.id from engineer e join user u on u.id=e.user_id where e.organization_id='org-north' and u.email=?`,
		[north.engineer.email],
	);
	const visit = async (site: string, entries: Record<string, unknown>[]) => {
		const number = `${site}-${day}`;
		const orderId = await value<number>(
			`insert into "order"(organization_id,number,customer_id,engineer_id,type,status,priority,description)
			select organization_id,?,id,?,'repair','in_progress','normal',? from customer where organization_id='org-north' limit 1 returning id`,
			[number, id, site],
		);
		await as(north.engineer, async () => {
			for (const entry of entries) {
				expect(
					await submit(saveOrderTime, { orderId: String(orderId), day, ...entry }),
				).toMatchObject({ status: 200 });
			}
		});
		return as(north.member, () => data(getOrder, number));
	};
	const atlas = await visit("Atlas", [
		{ workStart: "08:20", workEnd: "09:50", travelToMinutes: 20, distanceTo: 14 },
	]);
	const outward = { workStart: "10:15", travelToMinutes: 25, distanceTo: 18 };
	const home = { workEnd: "14:15", travelBackMinutes: 15, distanceBack: 9 };
	const bosch = await visit(
		"Bosch",
		split
			? [
					{ ...outward, workEnd: "12:00" },
					{ workStart: "12:30", ...home },
				]
			: [{ ...outward, ...home, breakMinutes: 30 }],
	);
	return { atlas, bosch };
}
