import { expect, test } from "vite-plus/test";

import { getPortalCalendar } from "#routes/(mobile)/(customer)/portal/customer.remote.ts";
import { getPlannerMonth } from "#routes/(mobile)/(planner)/planner/planner.remote.ts";
import { as, data, north, south, rows } from "#unit/lib/server/harness/index.ts";

test("the visible weeks include older appointments but no cancelled visits or other customers", async () => {
	// February 2038 starts Monday and ends Sunday. The first appointment is midnight in Amsterdam.
	await rows(
		`with recursive seq(n) as (select 1 union all select n+1 from seq where n<205)
insert into "order"(organization_id,customer_id,number,description,type,priority,status,scheduled_for)
select organization_id,customer_id,'CAL-'||n,'visit','repair','normal',case when n=2 then 'cancelled' else 'scheduled' end,
case when n=1 then unixepoch('2038-01-31 23:00') when n=3 then unixepoch('2038-03-01 11:00') else unixepoch('2038-02-01 12:00') end
from seq,portal_contact where organization_id='org-north' and email=?`,
		[north.customer.email],
	);
	const on = "2038-02-01";
	const calendar = await as(north.customer, () => data(getPortalCalendar, on));
	expect(calendar.counts).toEqual([{ on, count: 203 }]);
	expect(calendar.visits).toHaveLength(203);
	expect(calendar.visits[0].number).toBe("CAL-1");
	expect(await as(north.member, () => data(getPlannerMonth, on))).toEqual(calendar.counts);
	expect(await as(south.customer, () => data(getPortalCalendar, on))).toEqual({
		counts: [],
		visits: [],
	});
	expect(
		(await as(north.customer, () => data(getPortalCalendar, on), { timeZone: "UTC" })).visits,
	).toHaveLength(202);
	// Restrict the same contact to one site. Orders without a unit require a matching work site.
	await rows(
		`insert into customer_site(organization_id,customer_id,name,city,country)
 select organization_id,customer_id,'Calendar site','Test','NL' from portal_contact where organization_id='org-north' and email=?`,
		[north.customer.email],
	);
	await rows(`insert into order_site(organization_id,order_id,customer_id,site_id)
 select o.organization_id,o.id,o.customer_id,s.id from "order" o join customer_site s on s.customer_id=o.customer_id
 where o.number='CAL-1' and s.name='Calendar site'`);
	await rows(
		`insert into portal_contact_site(organization_id,contact_id,customer_id,site_id)
 select p.organization_id,p.id,p.customer_id,s.id from portal_contact p join customer_site s on s.customer_id=p.customer_id
 where p.email=? and s.name='Calendar site'`,
		[north.customer.email],
	);
	await rows(
		"update portal_contact set all_sites=0 where email=? and organization_id='org-north'",
		[north.customer.email],
	);
	const limited = await as(north.customer, () => data(getPortalCalendar, on));
	expect(limited.counts).toEqual([{ on, count: 1 }]);
	expect(limited.visits.map((v) => v.number)).toEqual(["CAL-1"]);
});
