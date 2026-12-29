import { hashPassword } from "better-auth/crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";

import { isManager, officeRoles } from "#lib/auth/roles.ts";
import type { OrderType } from "#lib/models.ts";
import { isOneOf } from "#lib/one-of.ts";
import type { Transaction } from "#lib/server/db/index.ts";

import { DEMO_PASSWORD, demoUsers } from "../demo.ts";
import * as schema from "../schema.ts";
import { now } from "./clock.ts";
import { linkDemoCustomer } from "./portal.ts";
import { toDay } from "./temporal.ts";

const { account, engineer, order, orderUnit, session, user } = schema;

/** The demo engineer's jobs: a job under way and another one today, then one on each of two days. */
const demoEngineerPlan = [
	{ days: 0, hours: 8, minutes: 0, status: "in_progress" },
	{ days: 0, hours: 13, minutes: 30, status: "scheduled" },
	{ days: 1, hours: 9, minutes: 0, status: "scheduled" },
	{ days: 3, hours: 10, minutes: 30, status: "scheduled" },
] as const;

/** A scheduled order the demo engineer may be given: its type, and how many units it's about. */
interface PlannedJob {
	id: number;
	type: OrderType;
	units: number;
}

/**
 * Which of the scheduled orders (`planned`, as they were made) the demo engineer gets, each with
 * its place in `demoEngineerPlan`. One of them an inspection, where there's one, second (planned,
 * not yet started): the portal's checklists need one, whatever the generated orders happen to be.
 * The others are of one unit: an order of several is planned work the seed fixed (SHLTR's
 * inspection of Weggemans' docks, Lev's to fill in on the portal), which stays planned.
 */
export function demoEngineerWork(planned: readonly PlannedJob[]) {
	const inspection = planned.find((job) => job.type === "inspection");
	const others = planned.filter((job) => job !== inspection && job.units < 2);
	return (inspection ? [others[0], inspection, ...others.slice(1)] : others)
		.filter(Boolean)
		.slice(0, demoEngineerPlan.length)
		.map((job, i) => ({ ...job, ...demoEngineerPlan[i] }));
}

/**
 * Links a demo field engineer's account to their organization's first engineer, and plans some of
 * the organization's scheduled work (of engineers with the same specialty) for them (see
 * `demoEngineerWork`), so the engineer portal has work to show.
 */
async function linkDemoEngineer(tx: Transaction, userId: string, organizationId: string) {
	const [first] = await tx
		.select({ id: engineer.id, specialty: engineer.specialty })
		.from(engineer)
		.where(and(eq(engineer.organizationId, organizationId), eq(engineer.active, true)))
		.orderBy(asc(engineer.id))
		.limit(1);
	await tx
		.update(engineer)
		.set({ userId })
		.where(and(eq(engineer.id, first.id), eq(engineer.organizationId, organizationId)));

	const planned = await tx
		.select({
			id: order.id,
			type: order.type,
			units: sql<number>`(select count(*) from ${orderUnit} where ${orderUnit.orderId} = ${order.id})`,
		})
		.from(order)
		.innerJoin(engineer, eq(order.engineerId, engineer.id))
		.where(
			and(
				eq(order.organizationId, organizationId),
				eq(order.status, "scheduled"),
				eq(engineer.specialty, first.specialty),
			),
		)
		.orderBy(asc(order.id));
	for (const { id, days, hours, minutes, status } of demoEngineerWork(planned)) {
		const scheduledFor = toDay(now)
			.add({ days })
			.toZonedDateTime({
				timeZone: Temporal.Now.timeZoneId(),
				plainTime: { hour: hours, minute: minutes },
			})
			.toInstant();
		await tx
			.update(order)
			.set({ engineerId: first.id, scheduledFor, status })
			.where(eq(order.id, id));
	}
}

/**
 * Demo users are recreated (with their password account, as better-auth's email sign-up would),
 * so a changed name or password always takes effect. Their sessions go with them.
 */
export async function createDemoUsers(tx: Transaction) {
	const existing = await tx
		.select({ id: user.id })
		.from(user)
		.where(
			inArray(
				user.email,
				demoUsers.map((u) => u.email),
			),
		);
	const ids = existing.map((u) => u.id);
	await tx.delete(session).where(inArray(session.userId, ids));
	await tx.delete(account).where(inArray(account.userId, ids));
	await tx.delete(user).where(inArray(user.id, ids));

	for (const { memberships, engineerIn, customerIn, ...demo } of demoUsers) {
		const id = crypto.randomUUID();
		await tx.insert(user).values({ id, ...demo, emailVerified: true });
		const joined = await tx
			.insert(schema.member)
			.values(
				// In order: the first is where they start when signing in.
				memberships.map((membership, i) => ({
					id: crypto.randomUUID(),
					userId: id,
					...membership,
					createdAt: new Date(now.getTime() - (memberships.length - i) * 1000),
				})),
			)
			.returning();
		// Split a few accounts between the demo office users. Leave room to assign others.
		for (const membership of joined) {
			if (!isOneOf(officeRoles, membership.role)) continue;
			const { organizationId } = membership;
			const customers = await tx
				.select({ customerId: schema.customer.id })
				.from(schema.customer)
				.where(eq(schema.customer.organizationId, organizationId))
				.orderBy(asc(schema.customer.id))
				.limit(3)
				.offset(isManager([membership.role]) ? 0 : 3);
			if (customers.length)
				await tx
					.insert(schema.customerManager)
					.values(customers.map((c) => ({ ...c, organizationId, memberId: membership.id })))
					.onConflictDoNothing();
		}
		await tx.insert(account).values({
			id: crypto.randomUUID(),
			accountId: id,
			providerId: "credential",
			userId: id,
			password: await hashPassword(DEMO_PASSWORD),
		});
		if (engineerIn) await linkDemoEngineer(tx, id, engineerIn);
		if (customerIn) await linkDemoCustomer(tx, { id, ...demo }, customerIn);
	}
}
