/**
 * What was done before for a customer, in the engineer portal: from their own order to a
 * colleague's done one, without prices. Which orders and what of them is
 * `orders/server/earlier.spec.ts`'s.
 */
import { expect, test } from "vite-plus/test";

import { fitsWidth, mobileViewport, organizations, rows, useApp, users } from "./app.ts";

const { north } = organizations;
const app = useApp({ user: users.engineer, viewport: mobileViewport });

test("an engineer opens a colleague's earlier work from their own order", async () => {
	const { page } = app;
	const [job] = await rows<{ number: string; earlier: string; colleague: string }>(
		`select o.number, d.number as earlier, c.name as colleague from "order" o
		 join engineer e on e.id = o.engineer_id join user u on u.id = e.user_id
		 join "order" d on d.customer_id = o.customer_id and d.status in ('completed', 'invoiced')
		 join engineer c on c.id = d.engineer_id and c.id <> e.id
		 where u.email = ? and o.organization_id = ? and o.status in ('scheduled', 'in_progress')
		 and exists (select 1 from order_line l where l.order_id = d.id)
		 order by o.id, coalesce(d.completed_at, d.created_at) desc limit 1`,
		[users.engineer, north.id],
	);
	await app.go(`/my/${job.number}`);
	await page.getByRole("link", { name: "Earlier work here" }).click();
	await page.waitForURL(`**/my/${job.number}/earlier`);
	await page.getByRole("heading", { name: "Earlier work here" }).waitFor();
	expect(await fitsWidth(page)).toBe(true);

	await page.locator(`[data-earlier="${job.earlier}"]`).click();
	await page.waitForURL(`**/my/${job.number}/earlier/${job.earlier}`);
	await page.getByRole("heading", { name: job.earlier }).waitFor();
	const text = await page.locator("main").innerText();
	expect(text).toContain(job.colleague);
	expect(text).toContain("Materials");
	expect(text).not.toContain("€");
	expect(await fitsWidth(page)).toBe(true);

	await page.getByRole("link", { name: "Earlier work here" }).first().click();
	await page.waitForURL(`**/my/${job.number}/earlier`);
});
