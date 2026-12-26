/**
 * The map on the seeded database: a day's visits with their sites' places, placing a site and what
 * happens to its place when its address changes, and the engineers' positions, which only the office
 * sees, only while they share them, and for a day.
 */
import { beforeAll, describe, expect, test } from "vite-plus/test";

import { updateCustomerSite } from "#lib/customers/detail/sites.remote.ts";
import { currentDay } from "#lib/dates.ts";
import { getMap, getSharing, placeSite, sharePosition } from "#modules/map/map.remote.ts";
import { forgetOldPositions } from "#modules/map/server/positions.ts";
import {
	as,
	asSystem,
	call,
	data,
	north,
	organizationId,
	rows,
	shltr,
	submit,
	value,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";

const day = "2033-07-14";
const ede = { latitude: 52.045, longitude: 5.665 };
const map = (who = north.member, on = day) => as(who, () => data(getMap, on));
const today = () => as(north.member, () => currentDay().toString());
const people = async () => (await map(north.member, await today())).engineers;

/** North's site the visit goes to, another in its town, and North's demo engineer. */
let site: number;
let engineerId: number;
beforeAll(async () => {
	const org = organizationId("north");
	const customer = await value<number>(
		"select customer_id from customer_site where organization_id = ? group by customer_id having count(*) = 1 limit 1",
		[org],
	);
	site = await value<number>("select id from customer_site where customer_id = ?", [customer]);
	await rows(
		"update customer_site set latitude = null, longitude = null, address = 'Dorpsstraat 1', city = 'Kaartdorp' where id = ?",
		[site],
	);
	engineerId = await value<number>(
		"select e.id from engineer e join user u on u.id = e.user_id where u.email = ? and e.organization_id = ?",
		[north.engineer.email, org],
	);
	for (const [number, status] of [
		["MAP-1", "scheduled"],
		["MAP-2", "cancelled"],
	])
		await rows(
			`insert into "order"(organization_id, customer_id, number, type, status, priority, description, scheduled_for, engineer_id)
			values (?, ?, ?, 'repair', ?, 'normal', 'Visit', unixepoch('${day} 08:00'), ?)`,
			[org, customer, number, status, engineerId],
		);
});

describe("a day's visits", () => {
	test("have who goes and where, without the cancelled ones", async () => {
		const { visits, engineers } = await map();
		expect(visits).toMatchObject([
			{
				number: "MAP-1",
				crew: [{ id: engineerId }],
				site: { id: site, latitude: null, longitude: null, near: null },
			},
		]);
		// Where someone is now says nothing about another day.
		expect(engineers).toEqual([]);
	});

	test("a site without a place says where its town is, going by the others there", async () => {
		const other = await value<number>(
			"select id from customer_site where organization_id = ? and id <> ? and latitude is not null limit 1",
			[organizationId("north"), site],
		);
		const [before] = await rows<{ city: string }>("select city from customer_site where id = ?", [
			other,
		]);
		await rows(
			"update customer_site set city = 'Kaartdorp', latitude = 52, longitude = 5 where id = ?",
			[other],
		);
		// South's sites say nothing about North's.
		await rows(
			"update customer_site set city = 'Kaartdorp' where organization_id = ? and latitude is not null",
			[organizationId("south")],
		);
		expect((await map()).visits[0].site?.near).toEqual({ latitude: 52, longitude: 5 });
		await rows("update customer_site set city = ? where id = ?", [before.city, other]);
	});

	test("are the tenant's own, and the office's", async () => {
		expect((await map(shltr.member)).visits).toEqual([]);
		expect(await as(north.engineer, () => call(getMap, day))).toMatchObject({ status: 403 });
		expect(
			await withoutModule("north", "map", () => as(north.member, () => call(getMap, day))),
		).toMatchObject({ status: 404 });
	});
});

describe("placing a site", () => {
	const place = (who: typeof north.member, input: object) =>
		as(who, () => call(placeSite, { id: site, version: 0, ...ede, ...input } as never));
	const stored = () => rows("select latitude, longitude from customer_site where id = ?", [site]);

	test("is refused for another tenant, and off the globe", async () => {
		expect(await place(shltr.member, {})).toMatchObject({ status: 404 });
		expect(await place(north.member, { latitude: 91 })).toMatchObject({ status: 400 });
		expect(await stored()).toEqual([{ latitude: null, longitude: null }]);
	});

	test("puts it on the map, logged, and refuses what someone else has moved since", async () => {
		expect(await place(north.member, {})).toMatchObject({ status: 200 });
		expect((await map()).visits[0].site).toMatchObject(ede);
		expect(
			await value(
				"select count(*) from activity where subject_type = 'site' and subject_id = ? and action = 'updated'",
				[String(site)],
			),
		).toBe(1);
		expect(await place(north.member, { latitude: 51 })).toMatchObject({ status: 400 });
		expect(await stored()).toEqual([ede]);
	});

	test("its place goes with its address, and stays through any other change", async () => {
		const edit = async (changes: Record<string, string>) => {
			const { version } = (await map()).visits[0].site!;
			const [now] = await rows<Record<string, string | null>>(
				"select name, address, postal_code as postalCode, city, country, priority from customer_site where id = ?",
				[site],
			);
			const fields = Object.fromEntries(Object.entries(now).map(([k, v]) => [k, v || "1234 AB"]));
			return as(north.member, () =>
				submit(updateCustomerSite, {
					id: String(site),
					version: String(version),
					contactName: "",
					contactPhone: "",
					contactEmail: "",
					contactChannel: "",
					preferredDay: "",
					slotStart: "",
					slotEnd: "",
					accessNotes: "",
					...fields,
					...changes,
				}),
			);
		};
		expect(await edit({ accessNotes: "Bel aan" })).toMatchObject({ status: 200 });
		expect(await stored()).toEqual([ede]);
		expect(await edit({ address: "Kerkstraat 2" })).toMatchObject({ status: 200 });
		expect(await stored()).toEqual([{ latitude: null, longitude: null }]);
	});
});

describe("where an engineer is", () => {
	const share = (place: typeof ede | null) => as(north.engineer, () => call(sharePosition, place));
	const sharing = () => as(north.engineer, () => data(getSharing));
	const own = async () => (await people()).find((one) => one.id === engineerId);

	test("is asked first, and seen by their own office once they share it", async () => {
		expect(await sharing()).toEqual({ shares: null, at: null });
		expect(await own()).toBeUndefined();
		expect(await share(ede)).toMatchObject({ status: 200 });
		expect(await own()).toMatchObject({ place: ede });
		expect(await sharing()).toMatchObject({ shares: true });
		const elsewhere = await map(shltr.member, await today());
		expect(elsewhere.engineers.some((one) => one.id === engineerId)).toBe(false);
	});

	test("is one place, that isn't logged", async () => {
		await share({ latitude: 52.5, longitude: 6 });
		expect(
			await rows("select latitude, longitude from engineer_position where engineer_id = ?", [
				engineerId,
			]),
		).toEqual([{ latitude: 52.5, longitude: 6 }]);
		expect(await value("select count(*) from activity where subject_type like '%position%'")).toBe(
			0,
		);
	});

	test("is gone after a day, though they still share", async () => {
		await rows("update engineer_position set at = unixepoch() - 86401 where engineer_id = ?", [
			engineerId,
		]);
		expect(await own()).toBeUndefined();
		expect(await asSystem("north", forgetOldPositions)).toBe(1);
		expect(
			await rows("select shares, latitude, at from engineer_position where engineer_id = ?", [
				engineerId,
			]),
		).toEqual([{ shares: 1, latitude: null, at: null }]);
	});

	test("is gone at once when they stop", async () => {
		await share(ede);
		await share(null);
		expect(await own()).toBeUndefined();
		expect(await sharing()).toEqual({ shares: false, at: null });
		expect(
			await value("select latitude from engineer_position where engineer_id = ?", [engineerId]),
		).toBeNull();
	});

	test("isn't the office's to say", async () => {
		expect(await as(north.member, () => call(sharePosition, ede))).toMatchObject({ status: 403 });
	});
});
