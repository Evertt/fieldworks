import { expect } from "vite-plus/test";

import { currentDay } from "#lib/dates.ts";
import { getOrder, saveOrderTime } from "#lib/orders/remotes.ts";
import { labourBasis } from "#lib/orders/time/time.ts";
import { getMyOrder, saveAssistedTime } from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import { as, data, north, submit, value } from "#unit/lib/server/harness/index.ts";

/** The two visits in docs/plans/field-assistance.md, saved through the engineer's form. */
export async function saveTravelDay(day: string, split = false, declaredReturn?: string) {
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
	const home = { declaredReturn, workEnd: "14:15", travelBackMinutes: 15, distanceBack: 9 };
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

/** A new visit for testing saves, with no labour and one outbound journey. */
export async function travelProposal(number: string) {
	const id = await value<number>(
		`insert into "order"(organization_id,number,customer_id,engineer_id,type,status,priority,description)
		 select e.organization_id,?,c.id,e.id,'repair','in_progress','normal','Atlas'
		 from engineer e join user u on e.user_id=u.id join customer c on e.organization_id=c.organization_id
		 where e.organization_id='org-north' and u.email=? limit 1 returning id`,
		[number, north.engineer.email],
	);
	return as(north.engineer, async () => {
		const { visit, order, time } = await data(getMyOrder, number);
		const day = currentDay().toString();
		const check = { orderId: id, timeReview: visit.timeReview!, clientKey: crypto.randomUUID() };
		const input = {
			...check,
			orderId: String(id),
			day,
			workStart: "",
			workEnd: "",
			travelToMinutes: 20,
			travelBackMinutes: 0,
			distanceTo: 14,
			distanceBack: 0,
			laborBasis: labourBasis(order.laborHours, time).key,
		};
		const send = () => as(north.engineer, () => submit(saveAssistedTime, input));
		return { id, number, input, check, send };
	});
}
