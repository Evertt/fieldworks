/** A day's visits, with where each is. */
import { and, asc, avg, isNotNull, ne } from "drizzle-orm";

import { siteColumns } from "#lib/customers/server/index.ts";
import { crewOn } from "#lib/orders/index.ts";
import { crewOf, plannedOn, workSitesOf } from "#lib/orders/server/index.ts";
import { editVersion } from "#lib/server/activity/version.ts";
import { inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { customer, customerSite, order } from "#lib/server/db/schema.ts";

import { isPlaced } from "../place.ts";

/**
 * The sites' addresses and places, with the version of each that placing it refuses a change since:
 * read at once, so a version never comes with an older address.
 */
async function placesOf(ids: number[]) {
	const found = await db
		.select({
			...siteColumns.address,
			country: customerSite.country,
			latitude: customerSite.latitude,
			longitude: customerSite.longitude,
			version: editVersion("site", customerSite.id),
		})
		.from(customerSite)
		.where(and(inTenant(customerSite), inList(customerSite.id, ids)));
	return new Map(found.map((site) => [site.id, site]));
}

/** About where the towns are: amid the sites there that have a place. */
async function townsAt(cities: string[]) {
	const found = await db
		.select({
			city: customerSite.city,
			latitude: avg(customerSite.latitude).mapWith(Number),
			longitude: avg(customerSite.longitude).mapWith(Number),
		})
		.from(customerSite)
		.where(
			and(
				inTenant(customerSite),
				inList(customerSite.city, cities),
				isNotNull(customerSite.latitude),
			),
		)
		.groupBy(customerSite.city);
	return new Map(found.map(({ city, ...place }) => [city, place]));
}

/**
 * The tenant's visits on `day` (cancelled ones left out), earliest first: who's there that day, and
 * the site they go to. A job at several sites is at the one to meet at. `near` is about where to look
 * for a site that has no place yet.
 */
export async function visitsOn(day: Temporal.PlainDate) {
	const jobs = await db
		.select({
			id: order.id,
			number: order.number,
			status: order.status,
			scheduledFor: order.scheduledFor,
			scheduledUntil: order.scheduledUntil,
			customer: { id: customer.id, name: customer.name },
		})
		.from(order)
		.innerJoin(...tenantJoin(customer, order.customerId))
		.where(
			and(inTenant(order), plannedOn({ from: day, until: day }), ne(order.status, "cancelled")),
		)
		.orderBy(asc(order.scheduledFor), asc(order.id));
	const ids = jobs.map((job) => job.id);
	const [crews, sites] = await Promise.all([crewOf(ids), workSitesOf(ids)]);
	const meetings = new Map(ids.map((id) => [id, sites.get(id)?.meeting]));
	const places = await placesOf([...meetings.values()].flatMap((site) => site?.id ?? []));
	const lost = [...places.values()].filter((site) => !isPlaced(site));
	const towns = await townsAt([...new Set(lost.map((site) => site.city))]);
	return jobs.map((job) => {
		const meeting = meetings.get(job.id);
		const site = meeting && places.get(meeting.id);
		return {
			...job,
			crew: crewOn(job, crews.get(job.id) ?? [], day).map(({ id, name }) => ({ id, name })),
			site: site ? { ...site, near: towns.get(site.city) ?? null } : null,
		};
	});
}
