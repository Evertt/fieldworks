import { expect, test } from "vite-plus/test";

import { getOrderStatistics } from "#lib/orders/statistics/statistics.remote.ts";
import { as, data, call, north, south, rows } from "#unit/lib/server/harness/index.ts";

test("the office sees its own local year across batches, including ties at midnight", async () => {
	await rows(`with recursive seq(n) as (select 1 union all select n+1 from seq where n<=50000)
insert into "order"(organization_id,customer_id,number,description,type,priority,status,created_at,completed_at)
select 'org-north',(select min(id) from customer where organization_id='org-north'),'YEAR-'||n,'annual','repair','normal','completed',
case when n=50001 then unixepoch('2037-12-31 23:00') when n<=3000 then unixepoch('2036-12-31 23:00') else unixepoch('2037-01-01')+n*600 end,
unixepoch('2038-01-01') from seq`);
	const filter = { year: 2037, type: null };
	const annual = () => data(getOrderStatistics, filter);
	const stats = await as(north.member, annual);
	expect(stats.total).toBe(50000);
	expect(stats.types[0].done).toBe(50000);
	expect(stats.months.reduce((sum, row) => sum + row.completed, 0)).toBe(stats.total);
	expect((await as(south.member, annual)).total).toBe(0);
	expect((await as(north.member, annual, { timeZone: "UTC" })).total).toBe(47001);
	expect(
		(await as(north.member, () => data(getOrderStatistics, { ...filter, type: "damage" }))).total,
	).toBe(0);
	expect((await as(north.customer, () => call(getOrderStatistics, filter))).status).toBe(403);
}, 20000);
