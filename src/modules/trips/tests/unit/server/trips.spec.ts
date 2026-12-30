import { expect, test } from "vite-plus/test";

import { approveProposals } from "#lib/orders/assistant/assistant.remote.ts";
import { setColleagues } from "#lib/orders/server/index.ts";
import { suggestSlot } from "#lib/orders/server/triage.ts";
import { collect } from "#lib/server/extensions.ts";
import { routeEndpoints } from "#lib/shells/engineer/extensions.ts";
import {
	acceptOffer,
	closeTrip,
	createTrip,
	getTripDepots,
	getTrips,
	myTrips,
	offerHelp,
	withdrawOffer,
} from "#modules/trips/trips.remote.ts";
import { getMyNotifications } from "#routes/(mobile)/(engineer)/notifications.remote.ts";
import {
	as,
	call,
	data,
	north,
	south,
	shltr,
	rows,
	value,
	submit,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";
import { day } from "#unit/temporal-support.ts";

const mine = () => as(north.engineer, () => data(myTrips));
const office = () => as(north.member, () => data(getTrips, {}));
const bells = () => as(north.engineer, () => data(getMyNotifications));
const worker = () =>
	value<number>(
		"select engineer.id from engineer join user on user.id=engineer.user_id where user.email=? and engineer.organization_id='org-north'",
		[north.engineer.email],
	);
const ref = (id: number) => ({ id: String(id) });
const make = (description: string, ids: number[], depot = {}) =>
	as(north.member, () =>
		submit(createTrip, {
			description,
			required: 1,
			...depot,
			stops: ids.map((orderId) => ({ orderId: String(orderId) })),
		}),
	);
const job = (number: string, at: string, lead: number | null = null) =>
	value<number>(
		`insert into "order"(organization_id,customer_id,number,type,status,priority,description,scheduled_for,engineer_id)
select organization_id,id,?,'repair',?,'normal','Private',unixepoch(?),? from customer where organization_id='org-north' limit 1 returning id`,
		[number, lead ? "scheduled" : "quote", at, lead],
	);
const apply = async (description: string, ids: number[], depot = {}) => {
	expect(await make(description, ids, depot)).toMatchObject({ status: 200 });
	const trip = (await mine()).find((t) => t.description === description)!;
	expect(trip.stops).toEqual([]);
	expect(
		await as(north.engineer, () => submit(offerHelp, { ...ref(trip.id), window: trip.window })),
	).toMatchObject({ status: 200 });
	const entry = (await office()).trips.find((t) => t.id === trip.id)!.crew[0];
	return { trip, id: ref(entry.id) };
};

test("office, engineer, tenant and module gates also apply to forged stop and offer ids", async () => {
	expect((await as(north.engineer, () => call(getTrips, {}))).status).toBe(403);
	expect((await as(north.customer, () => call(myTrips))).status).toBe(403);
	expect((await as(south.owner, () => call(getTrips, {}))).status).toBe(404);
	await withoutModule("north", "trips", async () =>
		expect((await as(north.engineer, () => call(myTrips))).status).toBe(404),
	);
	const foreign = await value<number>(
		`select id from "order" where organization_id='org-shltr' limit 1`,
	);
	expect(await make("Outside", [foreign])).toHaveProperty("issues");
	const one = await job("TRIP-1", "2033-06-07 09:00");
	expect(await make("Same", [one, one])).toHaveProperty("issues");
	const { trip, id } = await apply("Local", [one]);
	expect(
		(await as(shltr.owner, () => data(getTrips, {}))).trips.some((t) => t.id === trip.id),
	).toBe(false);
	expect(await as(shltr.owner, () => submit(acceptOffer, id))).toMatchObject({ status: 404 });
	expect(await as(shltr.engineer, () => submit(withdrawOffer, id))).toMatchObject({ status: 404 });
	expect(
		await as(shltr.engineer, () => submit(offerHelp, { ...ref(trip.id), window: trip.window })),
	).toMatchObject({ status: 404 });
	expect(await as(north.engineer, () => submit(acceptOffer, id))).toMatchObject({ status: 403 });
	expect(await as(north.engineer, () => submit(withdrawOffer, id))).toMatchObject({ status: 200 });
	expect(
		await as(north.engineer, () => submit(offerHelp, { ...ref(trip.id), window: trip.window })),
	).toMatchObject({ status: 200 });
	expect(await as(north.owner, () => submit(acceptOffer, id))).toMatchObject({ status: 404 });
	expect(await as(north.member, () => submit(closeTrip, ref(trip.id)))).toMatchObject({
		status: 200,
	});
	const current = (await mine()).find((t) => t.id === trip.id)!;
	expect(await as(north.member, () => submit(acceptOffer, ref(current.crew[0].id)))).toHaveProperty(
		"issues",
	);
});

const base = (name: string, org = "org-north") =>
	value<number>(
		"insert into depot(organization_id,name,address,latitude,longitude) values(?,?,'Test street 1',52,5) returning id",
		[org, name],
	);
const endpoints = (orderId: number, date: string) =>
	as(north.engineer, () => collect(routeEndpoints, { orderId, day: day(date) }));
const noLegs = { startDepotId: null, endDepotId: null };

test("crew acceptance plans unassigned stops, retains the lead on others and never grants independent order access", async () => {
	const me = await worker();
	const lead = await value<number>(
		"select id from engineer where organization_id='org-north' and id<>? and active=1 limit 1",
		[me],
	);
	const first = await job("TRIP-2", "2033-06-08 09:00");
	const last = await job("TRIP-3", "2033-06-08 10:00", lead);
	const depot = await base("Garage");
	const { trip, id } = await apply("Two stops", [first, last], { endDepotId: String(depot) });
	expect(
		(await bells()).entries.some(
			(e) => e.subject.type === "trip" && e.subject.label === trip.description,
		),
	).toBe(true);
	const accept = () => as(north.owner, () => submit(acceptOffer, id));
	expect(await accept()).toMatchObject({ status: 200 });
	expect(await accept()).toHaveProperty("issues");
	expect(await as(north.engineer, () => submit(withdrawOffer, id))).toHaveProperty("issues");
	expect(
		(await bells()).entries.some(
			(e) => e.subject.type === "trip_offer" && e.subject.label === trip.description,
		),
	).toBe(true);
	const read = async () => (await mine()).find((t) => t.id === trip.id)!;
	expect((await read()).state).toBe("full");
	expect((await read()).stops.map((s) => s.number)).toEqual(["TRIP-2", "TRIP-3"]);
	expect(await value('select engineer_id from "order" where id=?', [first])).toBe(me);
	expect(await value('select engineer_id from "order" where id=?', [last])).toBe(lead);
	expect(
		await value("select position from schedule_stop where engineer_id=? and order_id=?", [
			me,
			last,
		]),
	).toBe(2);
	expect(await endpoints(last, "2033-06-08")).toEqual([{ ...noLegs, endDepotId: depot }]);
	await as(north.member, () => setColleagues(last, []));
	expect(await endpoints(last, "2033-06-08")).toEqual([null]);
	expect((await read()).stops.map((s) => s.number)).toEqual(["TRIP-2"]);
});

test("only an assigned crew member on the corresponding stop gets that end of the trip", async () => {
	const start = await base("Workshop");
	const end = await base("Office");
	const foreign = await base("Foreign", "org-south");
	const date = "2034-06-08";
	const first = await job("TRIP-FIRST", date + " 08:00");
	const middle = await job("TRIP-MIDDLE", date + " 11:00");
	const last = await job("TRIP-LAST", date + " 14:00", await worker());
	expect(await as(north.member, () => data(getTripDepots))).not.toContainEqual({
		id: foreign,
		name: "Foreign",
	});
	expect((await as(north.customer, () => call(getTripDepots))).status).toBe(403);
	expect(await make("Outside base", [first], { endDepotId: String(foreign) })).toHaveProperty(
		"issues",
	);
	expect(await value("select count(*) from trip where description='Outside base'")).toBe(0);
	const { trip, id } = await apply("Linked", [first, middle, last], {
		startDepotId: String(start),
		endDepotId: String(end),
	});
	expect(await endpoints(last, date)).toEqual([null]);
	expect(await as(north.member, () => submit(acceptOffer, id))).toMatchObject({ status: 200 });
	expect(await endpoints(first, date)).toEqual([{ ...noLegs, startDepotId: start }]);
	expect(await endpoints(middle, date)).toEqual([noLegs]);
	expect(await endpoints(last, date)).toEqual([{ ...noLegs, endDepotId: end }]);
	expect(await endpoints(last, "2034-06-09")).toEqual([null]);
	expect(
		await as(shltr.engineer, () => collect(routeEndpoints, { orderId: first, day: day(date) })),
	).toEqual([null]);
	for (const module of ["trips", "schedule"] as const) {
		expect(await withoutModule("north", module, () => endpoints(first, date))).toEqual([]);
	}
	await rows("update depot set name='New office' where id=?", [end]);
	expect((await mine()).find((t) => t.id === trip.id)).toMatchObject({
		startPlace: "Workshop",
		endPlace: "New office",
	});
	await rows('update "order" set engineer_id=null where id in (?,?)', [first, last]);
	expect(await endpoints(first, date)).toEqual([null]);
	expect(await endpoints(last, date)).toEqual([null]);
	expect(await endpoints(middle, date)).toEqual([noLegs]);
});

test("one stop can link both legs to one base, but a typed name and an arrival time never link it", async () => {
	const depot = await base("Loods");
	const date = "2034-06-10";
	const one = await job("TRIP-ROUND", date + " 08:00");
	const linked = await apply("Round trip", [one], {
		startDepotId: String(depot),
		endDepotId: String(depot),
	});
	expect(await as(north.member, () => submit(acceptOffer, linked.id))).toMatchObject({
		status: 200,
	});
	expect(await endpoints(one, date)).toEqual([{ startDepotId: depot, endDepotId: depot }]);
	const other = await job("TRIP-FREE", date + " 14:00");
	const typed = await apply("Free text", [other], {
		startPlace: "Loods",
		endPlace: "Loods",
		endDay: date,
		endTime: "19:00",
	});
	expect(await as(north.member, () => submit(acceptOffer, typed.id))).toMatchObject({
		status: 200,
	});
	expect(await endpoints(other, date)).toEqual([noLegs]);
	expect((await mine()).find((t) => t.id === typed.trip.id)).toMatchObject({
		startPlace: "Loods",
		endPlace: "Loods",
	});
	await rows("delete from depot where id=?", [depot]);
	expect(await endpoints(one, date)).toEqual([noLegs]);
	expect((await mine()).find((t) => t.id === linked.trip.id)).toMatchObject({
		startPlace: "Loods",
		endPlace: "Loods",
	});
});

test("a long stop uses the actual first and last day, never a worker's shorter shift", async () => {
	const depot = await base("Long stay");
	const me = await worker();
	const one = await job("TRIP-LONG", "2034-06-12 08:00");
	await rows('update "order" set scheduled_until=scheduled_for+172800 where id=?', [one]);
	const { id } = await apply("Long visit", [one], {
		startDepotId: String(depot),
		endDepotId: String(depot),
	});
	expect(await as(north.member, () => submit(acceptOffer, id))).toMatchObject({ status: 200 });
	expect(await endpoints(one, "2034-06-12")).toEqual([{ ...noLegs, startDepotId: depot }]);
	expect(await endpoints(one, "2034-06-14")).toEqual([{ ...noLegs, endDepotId: depot }]);
	await rows(
		"insert into order_worker_days(organization_id,order_id,engineer_id,from_day,until_day) values('org-north',?,?,1,1)",
		[one, me],
	);
	expect(await endpoints(one, "2034-06-12")).toEqual([null]);
	expect(await endpoints(one, "2034-06-13")).toEqual([noLegs]);
	expect(await endpoints(one, "2034-06-14")).toEqual([null]);
});

test("a closed sign-up keeps its crew, but an invalid trip cannot supply or mask a depot", async () => {
	const depot = await base("Main yard");
	const date = "2034-06-18";
	const first = await job("TRIP-YARD", date + " 08:00");
	const middle = await job("TRIP-DETOUR", date + " 11:00");
	const last = await job("TRIP-RETURN", date + " 14:00");
	const { id, trip } = await apply("Workday", [first, middle, last], {
		startDepotId: String(depot),
	});
	expect(await as(north.member, () => submit(acceptOffer, id))).toMatchObject({ status: 200 });
	await as(north.member, () => submit(closeTrip, ref(trip.id)));
	expect(await endpoints(first, date)).toEqual([{ ...noLegs, startDepotId: depot }]);
	await rows('update "order" set scheduled_for=null where id=?', [middle]);
	expect(await endpoints(first, date)).toEqual([null]);
	// An older imported acceptance may still refer to the same order.
	await make("Replacement", [first], { endDepotId: String(depot) });
	await rows(
		"insert into trip_offer(organization_id,trip_id,engineer_id,accepted) select organization_id,id,?,1 from trip where description='Replacement'",
		[await worker()],
	);
	expect(await endpoints(first, date)).toEqual([{ ...noLegs, endDepotId: depot }]);
});

test("explicit depot legs outside the visit day are left out", async () => {
	const depot = await base("Night yard");
	const date = "2034-06-21";
	const one = await job("TRIP-NIGHT", date + " 08:00");
	const { id } = await apply("Overnight", [one], {
		startDepotId: String(depot),
		startDay: "2034-06-20",
		startTime: "18:00",
		endDepotId: String(depot),
		endDay: "2034-06-22",
		endTime: "09:00",
	});
	expect(await as(north.member, () => submit(acceptOffer, id))).toMatchObject({ status: 200 });
	expect(await endpoints(one, date)).toEqual([noLegs]);
});

test("a later absence, overlapping colleague booking or missing stop prevents the entire assignment", async () => {
	const me = await worker();
	const first = await job("TRIP-4", "2033-06-09 08:00");
	const last = await job("TRIP-5", "2033-06-09 10:00");
	const { id } = await apply("Guarded", [first, last]);
	const accept = () => as(north.member, () => submit(acceptOffer, id));
	const absence = await value<number>(
		"insert into workforce_absence(organization_id,engineer_id,start,end,paid,state) values('org-north',?,'2033-06-09','2033-06-09',1,'approved') returning id",
		[me],
	);
	expect(await accept()).toHaveProperty("issues");
	await rows("delete from workforce_absence where id=?", [absence]);
	const conflict = await job(
		"TRIP-6",
		"2033-06-09 09:00",
		await value<number>(
			"select id from engineer where organization_id='org-north' and id<>? limit 1",
			[me],
		),
	);
	await rows(
		"insert into order_colleague(organization_id,order_id,engineer_id) values('org-north',?,?)",
		[conflict, me],
	);
	expect(await accept()).toHaveProperty("issues");
	await rows('delete from "order" where id in (?,?)', [conflict, last]);
	expect(await accept()).toHaveProperty("issues");
	expect(await value('select status from "order" where id=?', [first])).toBe("quote");
});
test("an offer is for the window shown, even if a stop moves before or after volunteering", async () => {
	const first = await job("TRIP-7", "2033-06-10 08:00");
	const { trip, id } = await apply("Moved", [first]);
	await rows('update "order" set scheduled_for=scheduled_for+3600 where id=?', [first]);
	expect(await as(north.member, () => submit(acceptOffer, id))).toHaveProperty("issues");
	expect((await mine()).find((t) => t.id === trip.id)!.crew[0].stale).toBe(true);
	await as(north.engineer, () => submit(withdrawOffer, id));
	expect(
		await as(north.engineer, () => submit(offerHelp, { ...ref(trip.id), window: trip.window })),
	).toHaveProperty("issues");
});
test("two offers competing for the last place cannot both be accepted", async () => {
	const first = await job("TRIP-8", "2033-06-11 08:00");
	const { trip, id } = await apply("Last place", [first]);
	const second = await value<number>(
		"insert into trip_offer(organization_id,trip_id,engineer_id,availability) select organization_id,?,id,? from engineer where organization_id='org-north' and active=1 and id<>? limit 1 returning id",
		[trip.id, trip.window, await worker()],
	);
	const results = await Promise.all(
		[id, ref(second)].map((key) => as(north.member, () => submit(acceptOffer, key))),
	);
	expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 400]);
	expect(
		await value("select count(*) from trip_offer where trip_id=? and accepted=1", [trip.id]),
	).toBe(1);
});
test("an accepted route also reserves the time between stops", async () => {
	const one = await job("TRIP-9", "2033-06-12 08:00");
	const two = await job("TRIP-10", "2033-06-12 11:00");
	const between = await job("TRIP-11", "2033-06-12 09:00");
	const outer = await apply("Morning", [one, two]);
	const inner = await apply("Between", [between]);
	expect(await as(north.member, () => submit(acceptOffer, outer.id))).toMatchObject({
		status: 200,
	});
	expect(await as(north.member, () => submit(acceptOffer, inner.id))).toHaveProperty("issues");
});

test("dispatch respects an accepted crew's depot leg and gap until the stops are finished", async () => {
	const engineerId = await worker();
	const day = "2038-02-01";
	const first = await job("TRIP-A", day + " 10:00");
	const last = await job("TRIP-B", day + " 14:00");
	await rows('update "order" set scheduled_until=scheduled_for+3600 where id in (?,?)', [
		first,
		last,
	]);
	const report = await job("TRIP-C", day + " 11:00");
	await rows(`update "order" set status='awaiting_acceptance',scheduled_for=null where id=?`, [
		report,
	]);
	const now = Temporal.Instant.from(day + "T06:00Z");
	const propose = () =>
		as(north.member, () =>
			suggestSlot(
				[{ id: engineerId, name: "Sam", matches: true, specialty: "" }],
				"urgent",
				now.add({ hours: 4 }),
				now,
			),
		);
	expect(await propose()).toMatchObject({ day, time: "08:00" });
	const { id } = await apply("Depot", [first, last], { startDay: day, startTime: "08:00" });
	expect(await as(north.member, () => submit(acceptOffer, id))).toMatchObject({ status: 200 });
	expect((await propose())?.day).toBe("2038-02-02");
	for (const time of ["08:00", "12:00"]) {
		expect(
			await as(north.member, () =>
				data(approveProposals, [{ number: "TRIP-C", engineerId, day, time }]),
			),
		).toMatchObject({
			refused: ["TRIP-C"],
			reasons: ["This engineer is unavailable. Choose another time or engineer."],
		});
	}
	await rows(`update "order" set status='completed' where id in (?,?)`, [first, last]);
	expect(await propose()).toMatchObject({ day, time: "08:00" });
});

test("a proposal booked first without an end blocks a trip for two hours", async () => {
	const engineerId = await worker();
	const day = "2038-02-03";
	const report = await job("TRIP-D", day + " 08:00");
	await rows(`update "order" set status='awaiting_acceptance',scheduled_for=null where id=?`, [
		report,
	]);
	await rows(
		"insert into order_request(organization_id,order_id,reporter_name) values('org-north',?,'Contact')",
		[report],
	);
	expect(
		await as(north.member, () =>
			data(approveProposals, [{ number: "TRIP-D", engineerId, day, time: "09:00" }]),
		),
	).toMatchObject({ accepted: ["TRIP-D"] });
	for (const [at, status] of [
		["08:30", 400],
		["10:00", 200],
	] as const) {
		const { id } = await apply(at, [await job("TRIP-" + at, day + " " + at)]);
		expect(await as(north.member, () => submit(acceptOffer, id))).toMatchObject({ status });
	}
});

test("the board has the open and recent trips, and the older ones a page at a time", async () => {
	const now = Temporal.Now.instant();
	const days = (n: number) =>
		now
			.subtract({ hours: 24 * n })
			.toString()
			.slice(0, 19);
	let n = 0;
	/** A trip with one visit `at`, whose order has `status`. */
	const past = async (description: string, status: string, at: string, closed = 0) => {
		const orderId = await job(`TRIP-OLD-${++n}`, at);
		await rows('update "order" set status=? where id=?', [status, orderId]);
		const id = await value<number>(
			"insert into trip(organization_id,description,required,stop_count,closed) values('org-north',?,1,1,?) returning id",
			[description, closed],
		);
		await rows(
			"insert into trip_stop(organization_id,trip_id,order_id,position) values('org-north',?,?,1)",
			[id, orderId],
		);
		return id;
	};
	const overdue = await past("Overdue", "scheduled", days(90));
	const lately = await past("Lately", "completed", days(5));
	const old: number[] = [];
	for (let i = 0; i < 23; i++) old.push(await past(`Old ${i}`, "completed", days(60)));
	old.push(await past("Closed", "scheduled", days(60), 1));
	const gone = await past("Gone", "scheduled", days(60));
	await rows("delete from trip_stop where trip_id=?", [gone]);
	old.push(gone);
	// One stop cancelled, or deleted, closes it, though another was never done.
	for (const change of [
		`update "order" set status='cancelled' where id=?`,
		`delete from "order" where id=?`,
	]) {
		const mixed = await past("Mixed", "scheduled", days(60));
		const second = await job(`TRIP-OLD-${++n}`, days(60));
		await rows("update trip set stop_count=2 where id=?", [mixed]);
		await rows(
			"insert into trip_stop(organization_id,trip_id,order_id,position) values('org-north',?,?,2)",
			[mixed, second],
		);
		await rows(change, [second]);
		old.push(mixed);
	}

	const board = (before?: number) => as(north.member, () => data(getTrips, { before }));
	const first = await board();
	const shown = first.trips.map((trip) => trip.id);
	expect(shown).toEqual(expect.arrayContaining([overdue, lately]));
	expect(shown.filter((id) => old.includes(id))).toEqual([]);
	const next = await board(first.older!);
	expect(next.trips.map((trip) => trip.id)).toEqual(old.toReversed().slice(0, 20));
	expect(next.trips.find((trip) => trip.description === "Old 22")!.stops).toHaveLength(1);
	const last = await board(next.older!);
	expect(last.trips.map((trip) => trip.id)).toEqual(old.toReversed().slice(20));
	expect(last.older).toBeNull();

	const theirs = await as(shltr.owner, () => data(getTrips, { before: first.older! }));
	expect(theirs.trips).toEqual([]);
	const own = (await mine()).map((trip) => trip.id);
	expect(own).toContain(overdue);
	expect(own.filter((id) => old.includes(id))).toEqual([]);
});
