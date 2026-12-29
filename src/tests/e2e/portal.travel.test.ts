import { expect, test } from "vite-plus/test";

import { fixture, mobileViewport, rows, useApp, users } from "./app.ts";
import { signingJob } from "./portal-helpers.ts";

const app = useApp({ user: users.engineer, viewport: mobileViewport });

test("riding with a colleague counts both people's time and one van's distance", async () => {
	const job = await signingJob("RIDE-101");
	await fixture(
		`insert into order_time(organization_id,order_id,engineer_id,worker_name,day,travel_to_minutes,distance_to)
		 select o.organization_id,o.id,e.id,e.name,date('now','localtime'),20,14
		 from "order" o join engineer e on o.organization_id=e.organization_id
		 where o.id=? and e.id<>o.engineer_id limit 1`,
		[job.id],
	);
	await app.go(`/my/${job.number}`);
	await app.page.getByRole("button", { name: "Register time" }).click();
	const dialog = app.page.getByRole("dialog");
	await dialog.getByRole("button", { name: /Rode with/ }).click();
	expect(await dialog.getByLabel("Travel there (minutes)").inputValue()).toBe("20");
	expect(await dialog.getByLabel("Distance there (km)").inputValue()).toBe("0");
	await dialog.getByRole("button", { name: "Save" }).click();
	await app.toast("Time saved");
	expect(
		await rows(
			`select sum(travel_to_minutes+travel_back_minutes) as minutes,
		        sum(distance_to+distance_back) as km from order_time where order_id=?`,
			[job.id],
		),
	).toEqual([{ minutes: 40, km: 14 }]);
});
