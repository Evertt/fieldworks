import { VALHALLA_TENANTS } from "$app/env/private";
import { afterEach, expect, test, vi, onTestFinished } from "vite-plus/test";

import { currentDay, getTimeZone } from "#lib/dates.ts";
import { getOrder } from "#lib/orders/remotes.ts";
import { resolveJourney } from "#lib/orders/time/journey.ts";
import { reviewInterval } from "#lib/orders/time/review.ts";
import { labourBasis, timeTotals } from "#lib/orders/time/time.ts";
import { noteOwner } from "#lib/server/auth/index.ts";
import { saveCharges } from "#modules/charges/settings.remote.ts";
import {
	completeWork,
	getMyOrder,
	saveAssistedTime,
	setOut,
	startWork,
} from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import {
	estimateJourney,
	getMyJourney,
	travelPlaces,
} from "#routes/(mobile)/(engineer)/my/journey.remote.ts";
import { nearestBusiness } from "#routes/(mobile)/(engineer)/my/travel-sample.ts";
import {
	as,
	data,
	north,
	organizationId,
	rows,
	submit,
	value,
} from "#unit/lib/server/harness/index.ts";
import { drawn } from "#unit/signature.test-support.ts";
import { freezeNow } from "#unit/temporal-support.ts";

const org = organizationId("north");
const actor = north.engineer;
afterEach(() => {
	VALHALLA_TENANTS.length = 0;
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const modes = ["matched", "no location", "missing outward", "no routing", "core only"];
test.each(modes)("Atlas and Bosch with %s keep the same confirmed figures", async (mode) => {
	const afternoon = Temporal.Instant.from("2026-03-26T14:30Z");
	freezeNow(afternoon);
	const enabled = mode !== "core only";
	const locate = mode === "matched";
	// Each run has distinct business pins and a fresh pair of jobs. A previous
	// answer in the routing cache must not mask a failed request.
	const lat = 52 + modes.indexOf(mode) * 0.1;
	expect(
		await as(north.owner, () =>
			submit(saveCharges, { travel: 60, distance: 0.45, extra: 0, callOut: 0 }),
		),
	).toMatchObject({ status: 303 });
	if (!enabled) {
		// Last case in this isolated spec's copy of the demo.
		await rows("delete from organization_module where organization_id=?", [org]);
	}
	const routed = mode !== "no routing";
	if (routed) VALHALLA_TENANTS.push(org);
	const roads = vi.fn(async (_url: string, options: RequestInit & { body: string }) => {
		const {
			locations: [from, to],
		} = JSON.parse(options.body);
		expect([from.lat, to.lat]).toEqual([lat, lat]);
		const route = from.lon + "-" + to.lon;
		const legs: Record<string, [number, number]> = {
			"5-5.1": [14, 20],
			"5.1-5.2": [18, 25],
			"5.2-5": [9, 15],
		};
		if (mode === "missing outward" && route === "5.1-5.2")
			return new Response(null, { status: 503 });
		const [length, minutes] = legs[route];
		return Response.json({
			trip: { status: 0, units: "kilometers", summary: { length, time: minutes * 60 } },
		});
	});
	vi.stubGlobal("fetch", roads);
	const depot = await value<number>(
		"insert into depot(organization_id,name,address,latitude,longitude) values(?,?,'Office',?,5) returning id",
		[org, "Office " + mode, lat],
	);
	const rate = await value<number>(
		"select hourly_rate from engineer e join user u on u.id=e.user_id where e.organization_id=? and u.email=?",
		[org, actor.email],
	);
	const before = await rows("select * from engineer_position order by engineer_id");
	const manual: number[] = [];
	const visit = async (name: string, first: boolean) => {
		const number = name + "-" + depot;
		const orderId = await value<number>(
			`insert into "order"(organization_id,number,customer_id,engineer_id,type,status,priority,description,scheduled_for)
 select e.organization_id,?,c.id,e.id,'repair','scheduled','normal',?,?
 from engineer e join user u on e.user_id=u.id join customer c on e.organization_id=c.organization_id
 where e.organization_id=? and u.email=? limit 1 returning id`,
			[number, name, afternoon.epochMilliseconds / 1000, org, actor.email],
		);
		const siteId = await value<number>(
			`insert into customer_site(organization_id,customer_id,name,city,country,latitude,longitude)
 select organization_id,customer_id,?,'Test','NL',?,? from "order" where id=? returning id`,
			[name, lat, first ? 5.1 : 5.2, orderId],
		);
		await rows(
			`insert into order_site(organization_id,order_id,customer_id,site_id)
 select organization_id,id,customer_id,? from "order" where id=?`,
			[siteId, orderId],
		);
		const id = String(orderId);
		onTestFinished(async () => {
			await rows('delete from "order" where id=?', [orderId]);
		});
		await as(actor, async () => {
			const day = currentDay(),
				zone = getTimeZone(),
				owner = noteOwner();
			const at = (plainTime: string) =>
				day.toZonedDateTime({ timeZone: zone, plainTime }).toInstant();
			const point = async (action: "depart" | "start", longitude: number) => {
				if (!locate) return;
				const pins = await data(travelPlaces, { owner, orderId, action });
				return nearestBusiness(
					{
						timestamp: Date.now(),
						coords: {
							latitude: lat + 0.00012345,
							longitude,
							accuracy: 8,
						} as GeolocationCoordinates,
					},
					pins,
					Date.now(),
				);
			};
			const from = await point("depart", first ? 5 : 5.1);
			expect(await submit(setOut, { id })).toMatchObject({ status: 200 });
			const to = await point("start", first ? 5.1 : 5.2);
			expect(await submit(startWork, { id })).toMatchObject({ status: 200 });
			await rows(
				"update activity set created_at=case action when 'departed' then ? else ? end where organization_id=? and subject_type='order' and subject_id=? and action in ('departed','work_started')",
				[
					at(first ? "08:00" : "09:50").epochMilliseconds / 1000,
					at(first ? "08:20" : "10:15").epochMilliseconds / 1000,
					org,
					id,
				],
			);
			const state = await data(getMyOrder, number);
			const interval = reviewInterval(state.visit, at(first ? "09:50" : "14:15"), zone)!;
			const journey = await data(getMyJourney, id);
			const match =
				from && from.kind !== "site" && to?.kind === "site"
					? { from: { kind: from.kind, id: from.id }, siteId: to.id }
					: undefined;
			if (locate) expect(to?.id).toBe(siteId);
			const route = resolveJourney(
				journey,
				null,
				locate ? {} : { origin: first ? depot : "previous" },
				null,
				match,
			);
			expect(route.source).toBe(locate ? "phone" : "manual");
			expect(route.origin).toBe(first ? depot : "previous");
			if (route.origin !== "previous" && typeof route.origin !== "number")
				throw new Error("Missing business origin");
			const visit = { orderId, owner, day, siteId: route.destination!.id };
			const { estimate: there } = await data(estimateJourney, {
				...visit,
				...(route.origin === "previous"
					? { previousSiteId: route.from!.id }
					: { fromDepot: route.origin }),
			});
			const back = first
				? null
				: (await data(estimateJourney, { ...visit, toDepot: depot })).estimate;
			if (!first) expect(!!back).toBe(routed);
			if (!there) manual.push(orderId);
			expect(
				await submit(saveAssistedTime, {
					orderId: id,
					day: day.toString(),
					timeReview: state.visit.timeReview!,
					clientKey: crypto.randomUUID(),
					laborBasis: labourBasis(state.order.laborHours, state.time).key,
					workStart: interval.workStart,
					workEnd: interval.workEnd,
					breakMinutes: first ? 0 : 30,
					travelToMinutes: interval.travelToMinutes,
					distanceTo: there ? there.metres / 1000 : first ? 14 : 18,
					travelBackMinutes: first ? 0 : back?.seconds ? back.seconds / 60 : 15,
					distanceBack: first ? 0 : back ? back.metres / 1000 : 9,
				}),
			).toMatchObject({ status: 200 });
			expect(
				await submit(completeWork, {
					id,
					engineerSignature: drawn,
					signerName: "Robin Customer",
					signature: drawn,
				}),
			).toMatchObject({ status: 200 });
		});
		return as(north.member, () => data(getOrder, number));
	};
	const atlas = await visit("Atlas", true),
		bosch = await visit("Bosch", false);
	expect(manual).toEqual(
		!routed ? [atlas.order.id, bosch.order.id] : mode === "missing outward" ? [bosch.order.id] : [],
	);
	expect(timeTotals([...atlas.time, ...bosch.time])).toEqual({
		payable: 300,
		travel: 60,
		distance: 41,
	});
	expect(roads).toHaveBeenCalledTimes(routed ? 3 : 0);
	expect(await rows("select * from engineer_position order by engineer_id")).toEqual(before);
	for (const [job, work, travel, distance] of [
		[atlas, 90, 20, 14],
		[bosch, 210, 40, 27],
	] as const) {
		expect(job.order.status).toBe("completed");
		expect(job.time).toHaveLength(1);
		expect(job.order.laborHours).toBe(work / 60);
		const labor = Math.round((rate * work) / 60);
		expect(job.totals.labor).toBe(labor);
		expect(job.totals.total).toBe(labor + (enabled ? travel * 100 + distance * 45 : 0));
		expect(timeTotals(job.time)).toEqual({ payable: work, travel, distance });
		const charges = job.totals.costs.find((c) => c.label === "Service charges");
		if (enabled)
			expect(charges?.items).toMatchObject([
				{ key: "travel", amount: travel * 100 },
				{ key: "distance", amount: distance * 45 },
			]);
		else expect(charges).toBeUndefined();
	}
});
