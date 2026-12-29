import { expect, onTestFinished, test } from "vite-plus/test";

import { fixture, mobileViewport, organizations, rows, useApp, users } from "./app.ts";
import { signingJob } from "./portal-helpers.ts";

const app = useApp({ user: users.engineer, viewport: mobileViewport });

test("riding with a colleague counts both people's time and one van's distance", async () => {
	const job = await signingJob("RIDE-101");
	await fixture(
		`insert into order_time(organization_id,order_id,engineer_id,worker_name,day,travel_to_minutes,distance_to)
		 select o.organization_id,o.id,e.id,e.name,?,20,14
		 from "order" o join engineer e on o.organization_id=e.organization_id
		 where o.id=? and e.id<>o.engineer_id limit 1`,
		[Temporal.Now.plainDateISO().toString(), job.id],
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

test("the last stop has an independent return, restored until switched off and saved", async () => {
	const job = await signingJob("RIDE-102");
	const { page } = app;
	await app.go(`/my/${job.number}`);
	await page.getByRole("button", { name: "Register time" }).click();
	const dialog = page.getByRole("dialog");
	const toggle = dialog.getByRole("switch", { name: "Return trip" });
	const minutes = dialog.getByLabel("Travel back (minutes)");
	const distance = dialog.getByLabel("Distance back (km)");
	const save = async () => {
		await dialog.getByRole("button", { name: "Save" }).click();
		await app.toast("Time saved");
		await dialog.waitFor({ state: "hidden" });
	};
	const edit = page.getByRole("button", { name: /Change the time of/ });
	await dialog.getByLabel("Distance there (km)").fill("18");
	expect(await dialog.getByRole("button", { name: "Save" }).isEnabled()).toBe(true);
	await dialog.getByLabel("Travel there (minutes)").fill("25");
	await toggle.click();
	const hint = dialog.getByText("Enter the return trip below to include it.");
	await hint.waitFor();
	expect(await minutes.inputValue()).toBe("");
	expect(await distance.inputValue()).toBe("");
	await minutes.fill("15");
	await distance.fill("9");
	await hint.waitFor({ state: "hidden" });
	await toggle.click();
	await toggle.click();
	expect(await minutes.inputValue()).toBe("15");
	expect(await distance.inputValue()).toBe("9");
	await dialog.getByText("Total travel · 40 mins · 27 km").waitFor();
	await save();
	await edit.click();
	expect(await toggle.isChecked()).toBe(true);
	expect(await minutes.inputValue()).toBe("15");
	expect(await distance.inputValue()).toBe("9");
	await toggle.click();
	await save();
	await edit.click();
	expect(await toggle.isChecked()).toBe(false);
	await toggle.click();
	expect(await minutes.inputValue()).toBe("");
	expect(await distance.inputValue()).toBe("");
	expect(
		await rows(
			"select travel_to_minutes,travel_back_minutes,distance_to,distance_back from order_time where order_id=?",
			[job.id],
		),
	).toEqual([{ travel_to_minutes: 25, travel_back_minutes: 0, distance_to: 18, distance_back: 0 }]);
});

// Give this worker an empty diary without changing the seeded engineer's appointments.
test("remembering a single-job return is optional and a later appointment wins", async () => {
	const email = "round-trip@example.test";
	const org = organizations.north.id;
	await fixture("insert into user(id,name,email,email_verified) values('round-trip','Sam',?,1)", [
		email,
	]);
	onTestFinished(async () => {
		await app.signIn(users.engineer);
		await fixture("delete from engineer where user_id='round-trip'");
		await fixture("delete from user where id='round-trip'");
	});
	await fixture(
		"insert into member(id,organization_id,user_id,role,created_at) values('round-trip',?,'round-trip','engineer',?)",
		[org, Date.now()],
	);
	await fixture(
		`insert into engineer(organization_id,name,email,phone,specialty,region,hourly_rate,hired_at,user_id)
		select organization_id,'Sam',?,phone,specialty,region,hourly_rate,hired_at,'round-trip' from engineer where organization_id=? limit 1`,
		[email, org],
	);
	const job = await signingJob("RIDE-103");
	const noon = Temporal.Now.zonedDateTimeISO().withPlainTime("12:00").epochMilliseconds / 1000;
	const schedule = (id: number, at: number) =>
		fixture(
			`update "order" set engineer_id=(select id from engineer where user_id='round-trip'), scheduled_for=? where id=?`,
			[at, id],
		);
	await schedule(job.id, noon);
	const [depot] = await fixture<{ id: number }>(
		"insert into depot(organization_id,name,address,latitude,longitude) values(?,'Main workshop','Example',52,5) returning id",
		[org],
	);
	onTestFinished(async () => {
		await fixture("delete from depot where id=?", [depot.id]);
	});
	await app.signIn(email);
	await app.go(`/my/${job.number}`);
	const { page } = app;
	const add = page.getByRole("button", { name: "Register time" });
	const dialog = page.getByRole("dialog");
	const toggle = dialog.getByRole("switch", { name: "Return trip" });
	const usual = dialog.getByRole("checkbox", { name: /single-job/ });
	const cancel = dialog.getByRole("button", { name: "Cancel" });
	const enter = async () => {
		await add.click();
		await dialog.getByLabel("Travel there (minutes)").fill("20");
		await dialog.getByLabel("Distance there (km)").fill("14");
	};
	await enter();
	await dialog.getByRole("button").filter({ hasText: "Choose starting point" }).click();
	await dialog.getByLabel("Starting point", { exact: true }).selectOption(String(depot.id));
	await dialog.getByRole("checkbox", { name: /Remember as my starting depot/ }).click();
	await dialog.getByRole("button").filter({ hasText: "From Main workshop" }).click();
	await toggle.click();
	await usual.click();
	await dialog.getByText("Total travel · 40 mins · 28 km").waitFor();
	await cancel.click();
	await enter();
	await dialog
		.getByRole("button")
		.filter({ hasText: /From Main workshop.*Usual depot/ })
		.waitFor();
	expect(await toggle.isChecked()).toBe(true);
	await usual.click();
	await dialog.getByText("Total travel · 40 mins · 28 km").waitFor();
	await cancel.click();
	await enter();
	expect(await toggle.isChecked()).toBe(false);
	await toggle.click();
	await dialog.getByLabel("Travel back (minutes)").fill("15");
	await dialog.getByLabel("Distance back (km)").fill("9");
	await usual.click();
	await dialog.getByText("Total travel · 35 mins · 23 km").waitFor();
	await cancel.click();
	const next = await signingJob("RIDE-104");
	await schedule(next.id, noon + 3600);
	await page.reload();
	await enter();
	expect(await toggle.isChecked()).toBe(false);
	await dialog.getByText(/Next stop/).waitFor();
	await dialog.getByRole("button", { name: "Save" }).click();
	await app.toast("Time saved");
	expect(
		await rows(
			"select travel_to_minutes,travel_back_minutes,distance_to,distance_back from order_time where order_id=?",
			[job.id],
		),
	).toEqual([{ travel_to_minutes: 20, travel_back_minutes: 0, distance_to: 14, distance_back: 0 }]);
});

test("linked depot proposes the round trip, changing the origin stops copying and keeps manual figures", async () => {
	const job = await signingJob("RIDE-105");
	const org = organizations.north.id;
	const [base] = await fixture<{ id: number }>(
		"insert into depot(organization_id,name,address,latitude,longitude) values(?,'West','Test',52,5) returning id",
		[org],
	);
	const [trip] = await fixture<{ id: number }>(
		"insert into trip(organization_id,description,required,stop_count) values(?,'Depot test',1,1) returning id",
		[org],
	);
	onTestFinished(async () => {
		await fixture("delete from trip where id=?", [trip.id]);
		await fixture("delete from depot where id=?", [base.id]);
	});
	await fixture('update "order" set scheduled_for=? where id=?', [
		Temporal.Now.zonedDateTimeISO().withPlainTime("12:00").epochMilliseconds / 1000,
		job.id,
	]);
	await fixture(
		"insert into trip_stop(organization_id,trip_id,order_id,position) values(?,?,?,1)",
		[org, trip.id, job.id],
	);
	await fixture(
		'insert into trip_offer(organization_id,trip_id,engineer_id,accepted) select organization_id,?,engineer_id,1 from "order" where id=?',
		[trip.id, job.id],
	);
	for (const side of ["start", "end"])
		await fixture("insert into trip_depot(organization_id,trip_id,side,depot_id) values(?,?,?,?)", [
			org,
			trip.id,
			side,
			base.id,
		]);
	await app.go(`/my/${job.number}`);
	await app.page.getByRole("button", { name: "Register time" }).click();
	const dialog = app.page.getByRole("dialog");
	const toggle = dialog.getByRole("switch", { name: "Return trip" });
	await dialog
		.getByRole("button")
		.filter({ hasText: /From West.*Trip/ })
		.waitFor({ timeout: 8000 });
	expect(await toggle.isChecked()).toBe(true);
	await dialog.getByLabel("Travel there (minutes)").fill("25");
	await dialog.getByLabel("Distance there (km)").fill("18");
	await dialog.getByText("Total travel · 50 mins · 36 km").waitFor();
	await dialog
		.getByRole("button")
		.filter({ hasText: /From West.*Trip/ })
		.click();
	const end = dialog.getByLabel("Return destination");
	await end.selectOption("other");
	expect(await toggle.isChecked()).toBe(true);
	expect(await dialog.getByLabel("Travel back (minutes)").inputValue()).toBe("");
	await toggle.click();
	await end.waitFor({ state: "hidden" });
	await toggle.click();
	await end.selectOption(String(base.id));
	await dialog.getByText("Total travel · 50 mins · 36 km").waitFor();
	await dialog.getByLabel("Travel back (minutes)").fill("19");
	await dialog.getByLabel("Starting point", { exact: true }).selectOption("home");
	expect(await dialog.getByLabel("Travel back (minutes)").inputValue()).toBe("19");
	expect(await dialog.getByLabel("Distance back (km)").inputValue()).toBe("");
	await dialog.getByText("Total travel · 44 mins · 18 km").waitFor();
	await dialog.getByLabel("Starting point", { exact: true }).selectOption(String(base.id));
	expect(await dialog.getByLabel("Travel back (minutes)").inputValue()).toBe("19");
	expect(await dialog.getByLabel("Distance back (km)").inputValue()).toBe("18");
	await dialog.getByLabel("Distance back (km)").fill("12");
	await dialog.getByRole("button", { name: "Save" }).click();
	await app.toast("Time saved");
	expect(
		await rows("select travel_back_minutes,distance_back from order_time where order_id=?", [
			job.id,
		]),
	).toEqual([{ travel_back_minutes: 19, distance_back: 12 }]);
});
