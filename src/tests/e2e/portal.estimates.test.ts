import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { afterAll, beforeAll, expect, onTestFinished, test } from "vite-plus/test";

import { fixture, mobileViewport, organizations, rows, useApp, users, value } from "./app.ts";
import { startServer } from "./global-setup.ts";
import { authSecret, lane } from "./lane.ts";
import { signingJob } from "./portal-helpers.ts";

const app = useApp({ user: users.engineer, viewport: mobileViewport });
const driver = "routes@example.test";
const org = organizations.north.id;
// A local Valhalla double. Longitude identifies a synthetic stop, including direction.
const routes = new Map([
	["5-5.1", [14, 20]],
	["5.1-5", [16, 23]],
	["5.1-5.2", [18, 25]],
	["5.2-5", [9, 15]],
	["5.3-5.2", [0.36, 2]],
	["5.4-5.2", [18, 30]],
]);
let waiting: Promise<void> | undefined;
const router = createServer(async (req, res) => {
	let body = "";
	for await (const chunk of req) body += chunk;
	const key = JSON.parse(body)
		.locations.map((point: { lon: number }) => point.lon)
		.join("-");
	const pair = routes.get(key);
	if (!pair || req.method !== "POST" || req.url !== "/route") {
		res.writeHead(400).end(JSON.stringify({ error_code: 171 }));
		return;
	}
	if (key === "5.4-5.2") await waiting;
	const [length, minutes] = pair;
	res.end(
		JSON.stringify({
			trip: { status: 0, units: "kilometers", summary: { length, time: minutes * 60 } },
		}),
	);
});
let server: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => {
	router.listen(0, "127.0.0.1");
	await once(router, "listening");
	server = await startServer(lane.databaseURL, lane.outbox + ".routes", {
		BETTER_AUTH_SECRET: authSecret,
		VALHALLA_TENANTS: org,
		TRAVEL_HISTORY_TENANTS: org,
		VALHALLA_URL: "http://127.0.0.1:" + (router.address() as AddressInfo).port + "/route",
	});
});
afterAll(async () => {
	router.close();
	await server?.stop();
});

async function depot(name: string, longitude: number) {
	const [base] = await fixture<{ id: number }>(
		"insert into depot(organization_id,name,address,latitude,longitude) values(?,?,'Test',52,?) returning id",
		[org, name, longitude],
	);
	onTestFinished(async () => {
		await fixture("delete from depot where id=?", [base.id]);
	});
	return String(base.id);
}

async function stop(name: string, longitude: number, ownDay = false) {
	const job = await signingJob("DIST-" + name);
	if (ownDay)
		await fixture(
			`update "order" set engineer_id=(select id from engineer where user_id='route-day') where id=?`,
			[job.id],
		);
	const [site] = await fixture<{ id: number }>(
		`insert into customer_site(organization_id,customer_id,name,city,country,latitude,longitude)
		select organization_id,customer_id,?,'Test','NL',52,? from "order" where id=? returning id`,
		[name, longitude, job.id],
	);
	await fixture(
		`insert into order_site(organization_id,order_id,customer_id,site_id)
	select organization_id,id,customer_id,? from "order" where id=?`,
		[site.id, job.id],
	);
	onTestFinished(async () => {
		await fixture("delete from order_site where order_id=?", [job.id]);
		await fixture("delete from customer_site where id=?", [site.id]);
	});
	await app.go(server.baseURL + "/my/" + job.number);
	expect(app.path()).toBe("/my/" + job.number);
	return job;
}

test("office to Atlas to Bosch and back saves 41 km without typing a distance", async () => {
	// No other work on the seeded engineer's calendar can become the previous job.
	await fixture("insert into user(id,name,email,email_verified) values('route-day','Sam',?,1)", [
		driver,
	]);
	onTestFinished(async () => {
		await app.signIn(users.engineer);
		await fixture("delete from engineer where user_id='route-day'");
		await fixture("delete from user where id='route-day'");
	});
	await fixture(
		"insert into member(id,organization_id,user_id,role,created_at) values('route-day',?,'route-day','engineer',?)",
		[org, Date.now()],
	);
	await fixture(
		`insert into engineer(organization_id,name,email,phone,specialty,region,hourly_rate,hired_at,user_id)
		select organization_id,'Sam',?,phone,specialty,region,hourly_rate,hired_at,'route-day' from engineer where organization_id=? limit 1`,
		[driver, org],
	);
	await app.signIn(driver);
	const office = await depot("Office", 5);
	const atlas = await stop("Atlas", 5.1, true);
	const { page } = app;
	const dialog = page.getByRole("dialog");
	const outward = dialog.getByLabel("Distance there (km)");
	const back = dialog.getByLabel("Distance back (km)");
	const toggle = dialog.getByRole("switch", { name: "Return trip" });
	const origin = dialog.getByLabel("Starting point", { exact: true });
	const end = dialog.getByLabel("Return destination");
	const save = async () => {
		await dialog.getByRole("button", { name: "Save", exact: true }).click();
		await app.toast("Time saved");
		await dialog.waitFor({ state: "hidden" });
	};
	await page.getByRole("button", { name: "Review time and travel" }).click();
	await dialog.getByRole("button").filter({ hasText: "Choose starting point" }).click();
	await origin.selectOption(office);
	await expect.poll(() => outward.inputValue()).toBe("14");
	await toggle.click();
	await end.selectOption(office);
	await expect.poll(() => back.inputValue()).toBe("16");
	await dialog.getByLabel("Travel back (minutes)").fill("");
	const submit = dialog.getByRole("button", { name: "Save", exact: true });
	await dialog.getByText("Enter the travel time or 0 minutes.").waitFor();
	expect(await submit.isDisabled()).toBe(true);
	await toggle.click();
	expect(await submit.isEnabled()).toBe(true);
	await dialog.getByText("Total travel · 20 mins · 14 km").waitFor();
	await save();
	await page.getByRole("button", { name: "Register time" }).click();
	expect(await outward.inputValue()).toBe("");
	expect(await origin.count()).toBe(0);
	expect(await toggle.isChecked()).toBe(false);
	await page.keyboard.press("Escape");
	await dialog.waitFor({ state: "hidden" });
	// The first visit is now the engineer's own previous timed work.
	await fixture(
		"update order_time set work_start='08:20',work_end='09:50',work_minutes=90 where order_id=?",
		[atlas.id],
	);
	await fixture(`update "order" set status='completed',completed_at=unixepoch() where id=?`, [
		atlas.id,
	]);
	const bosch = await stop("Bosch", 5.2, true);
	await page.getByRole("button", { name: "Register time" }).click();
	await dialog.getByRole("button").filter({ hasText: "Choose starting point" }).click();
	await origin.selectOption("previous");
	await expect.poll(() => outward.inputValue()).toBe("18");
	await toggle.click();
	await end.selectOption(office);
	await dialog.getByText("Total travel · 40 mins · 27 km").waitFor();
	expect(await back.inputValue()).toBe("9");
	await save();
	expect(
		await rows(
			"select travel_to_minutes,distance_to,travel_back_minutes,distance_back from order_time where order_id in (?,?) order by order_id",
			[atlas.id, bosch.id],
		),
	).toEqual([
		{ travel_to_minutes: 20, distance_to: 14, travel_back_minutes: 0, distance_back: 0 },
		{ travel_to_minutes: 25, distance_to: 18, travel_back_minutes: 15, distance_back: 9 },
	]);
	expect(
		await value(
			"select count(*) from manual_distance d join order_time t on t.id=d.entry_id where t.order_id in (?,?)",
			[atlas.id, bosch.id],
		),
	).toBe(0);
});

test("a short leg shows rounding and late estimates respect edits and clearing", async () => {
	const nearby = await depot("Nearby", 5.3);
	const slow = await depot("Long drive", 5.4);
	const job = await stop("Short", 5.2);
	const { page } = app;
	const dialog = page.getByRole("dialog");
	await page.getByRole("button", { name: "Register time" }).click();
	await dialog.getByRole("button").filter({ hasText: "Choose starting point" }).click();
	const origin = dialog.getByLabel("Starting point", { exact: true });
	const distance = dialog.getByLabel("Distance there (km)");
	await origin.selectOption(nearby);
	await dialog.getByText("< 1 km · saved as 0 km").waitFor();
	expect(await distance.inputValue()).toBe("0");
	const { promise, resolve } = Promise.withResolvers<void>();
	waiting = promise;
	try {
		await origin.selectOption(slow);
		await dialog.getByText("Calculating route…").waitFor();
		await distance.fill("21");
		resolve();
		await expect.poll(() => dialog.getByLabel("Travel there (minutes)").inputValue()).toBe("30");
		expect(await distance.inputValue()).toBe("21");
		await distance.fill("");
		await origin.selectOption(nearby);
		await expect.poll(() => dialog.getByLabel("Travel there (minutes)").inputValue()).toBe("2");
		expect(await distance.inputValue()).toBe("");
		await dialog.getByText("Distance unknown").waitFor();
		await origin.selectOption(slow);
		await expect.poll(() => dialog.getByLabel("Travel there (minutes)").inputValue()).toBe("30");
		await distance.fill("21");
		await dialog.getByRole("button", { name: "Save", exact: true }).click();
		await app.toast("Time saved");
		expect(
			await value(
				"select kilometres from manual_distance d join order_time t on t.id=d.entry_id where t.order_id=?",
				[job.id],
			),
		).toBe(21);
	} finally {
		resolve();
		waiting = undefined;
	}
});

test("when routing fails, three manual days suggest a distance but no minutes", async () => {
	const base = await depot("Base", 5.5);
	const job = await stop("Offline", 5.2);
	const { page } = app;
	const dialog = page.getByRole("dialog");
	const distance = dialog.getByLabel("Distance there (km)");
	const open = async () => {
		await page.getByRole("button", { name: "Register time" }).click();
		await dialog.getByRole("button").filter({ hasText: "Choose starting point" }).click();
		await dialog.getByLabel("Starting point", { exact: true }).selectOption(base);
	};
	await open();
	await dialog.getByText("Distance unknown").waitFor();
	await distance.fill("17");
	expect(await dialog.getByRole("button", { name: "Save", exact: true }).isDisabled()).toBe(true);
	await dialog.getByLabel("Travel there (minutes)").fill("25");
	await dialog.getByRole("button", { name: "Save", exact: true }).click();
	await app.toast("Time saved");
	// Reuse the real server-issued route version for two more days at the same site.
	const [entry] = await rows<{ entry_id: number; day: string }>(
		"select entry_id,d.day from manual_distance d join order_time t on t.id=d.entry_id where t.order_id=?",
		[job.id],
	);
	const day = (days: number) => Temporal.PlainDate.from(entry.day).subtract({ days }).toString();
	await fixture("update order_time set day=? where id=?", [day(3), entry.entry_id]);
	await fixture("update manual_distance set day=? where entry_id=?", [day(3), entry.entry_id]);
	for (const offset of [2, 1]) {
		const [copy] = await fixture<{ id: number }>(
			`insert into order_time(organization_id,order_id,engineer_id,worker_name,day,distance_to)
			 select organization_id,order_id,engineer_id,worker_name,?,18 from order_time where id=? returning id`,
			[day(offset), entry.entry_id],
		);
		await fixture(
			`insert into manual_distance(organization_id,entry_id,leg,engineer_id,route,day,kilometres)
			 select organization_id,?,leg,engineer_id,route,?,18 from manual_distance where entry_id=?`,
			[copy.id, day(offset), entry.entry_id],
		);
	}
	await app.go(server.baseURL + "/my/" + job.number);
	await open();
	await dialog.getByText("Previous trips", { exact: true }).waitFor();
	expect(await distance.inputValue()).toBe("18");
	const minutes = dialog.getByLabel("Travel there (minutes)");
	await dialog.getByLabel("Start", { exact: true }).fill("08:00");
	await dialog.getByLabel("End", { exact: true }).fill("09:00");
	const save = dialog.getByRole("button", { name: /^(Save$|Replace )/ });
	expect(await minutes.inputValue()).toBe("");
	expect(await save.isDisabled()).toBe(true);
	await minutes.fill("0");
	await save.click();
	await app.toast("Time saved");
	expect(
		await rows("select travel_to_minutes,distance_to from order_time where order_id=? and day=?", [
			job.id,
			entry.day,
		]),
	).toEqual([{ travel_to_minutes: 0, distance_to: 18 }]);
});

for (const [mode, sharing] of [
	["off", false],
	["denied", false],
	["matched", false],
	["off", true],
	["matched", true],
	["delayed", false],
] as const)
	test(
		"location " +
			mode +
			" and Map sharing " +
			sharing +
			" never shares a travel fix or holds up either job action",
		async () => {
			const { page } = app;
			page.setDefaultTimeout(7500);
			await depot("Warehouse", 5);
			if (sharing) {
				await page.context().grantPermissions(["geolocation"]);
				await page.context().setGeolocation({ latitude: 52.25, longitude: 5.2 });
				await app.go(server.baseURL + "/my");
				await page.getByRole("button", { name: "Share my location" }).click();
				await page.getByText(/Location shared/).waitFor();
				onTestFinished(async () => {
					await app.go(server.baseURL + "/my");
					await page.getByRole("button", { name: "Stop sharing" }).click();
					await page.getByText("You're not sharing your location.").waitFor();
				});
			}
			const job = await stop("Phone-" + mode, 5.1);
			await fixture(
				"update \"order\" set status='scheduled',scheduled_for=unixepoch() where id=?",
				[job.id],
			);
			// These cases share a device and account. Start each with no travel choice.
			await page.evaluate(() => {
				for (const key of Object.keys(localStorage))
					if (key.startsWith("travel-fill:")) localStorage.removeItem(key);
			});
			await page.reload();
			const depart = page.getByRole("button", { name: "On my way" });
			await depart.waitFor();
			const sent: string[] = [];
			page.on("request", (request) => {
				sent.push(request.url(), request.postData() ?? "");
			});
			const positions = () => rows("select * from engineer_position order by engineer_id");
			const before = await positions();
			await page.evaluate((mode) => {
				let calls = 0;
				Object.defineProperty(navigator, "geolocation", {
					configurable: true,
					value: {
						getCurrentPosition(success: PositionCallback, error: PositionErrorCallback) {
							document.body.dataset.samples = String(++calls);
							if (mode === "delayed") return;
							if (mode === "denied") {
								error({ code: 1 } as GeolocationPositionError);
								return;
							}
							success({
								coords: {
									latitude: 52.00012345,
									longitude: calls === 1 ? 5.00012345 : 5.10012345,
									accuracy: 8,
								},
								timestamp: Date.now(),
							} as GeolocationPosition);
						},
					},
				});
			}, mode);
			const setting = page.getByRole("switch", { name: "Fill in travel details" });
			await page.locator("summary").filter({ hasText: "Fill in travel details" }).click();
			expect(await setting.isChecked()).toBe(false);
			if (mode !== "off") await setting.click();
			await depart.click();
			await app.toast("The customer knows you're on the way");
			if (mode === "denied") {
				await page.getByText(/Precise location is unavailable/).waitFor();
				expect(await setting.isChecked()).toBe(false);
			}
			await page.getByRole("button", { name: "Start job" }).click();
			await app.toast("Job started");
			expect(await page.locator("body").getAttribute("data-samples")).toBe(
				mode === "off" ? null : mode === "denied" ? "1" : "2",
			);
			if (mode === "matched") {
				await page.getByRole("button", { name: "Review time and travel" }).click();
				const dialog = page.getByRole("dialog");
				await dialog.getByText(/Matched on your phone/).waitFor();
				await expect.poll(() => dialog.getByLabel("Distance there (km)").inputValue()).toBe("14");
			}
			expect(await positions()).toEqual(before);
			const log = await rows("select * from activity where subject_type='order' and subject_id=?", [
				String(job.id),
			]);
			const stored = await page.evaluate(() => [
				JSON.stringify(localStorage),
				JSON.stringify(sessionStorage),
			]);
			expect(JSON.stringify([...sent, log, ...stored])).not.toMatch(/52\.0001|5\.[01]001/);
		},
	);
