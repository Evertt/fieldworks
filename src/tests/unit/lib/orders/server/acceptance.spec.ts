import { isHttpError } from "@sveltejs/kit";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vite-plus/test";

import { requestOrder } from "#lib/orders/server/acceptance.ts";
import { assignOrder } from "#lib/orders/server/order-changes.ts";
import type { Tenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { order, orderRequest, orderUnit } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";

const locals: { user?: { id: string; name: string }; tenant?: Tenant } = {};
const logged = vi.fn();
const parts = vi.fn(async (_change: unknown) => {});

vi.mock("$app/server", async (importOriginal) => ({
	...(await importOriginal<object>()),
	getRequestEvent: () => ({ locals }),
}));
// The work record's scopes ask the registry, which this service doesn't.
vi.mock("#lib/server/access/index.ts", () => ({}));
vi.mock("#lib/server/activity/index.ts", async () => ({
	recordActivity: (_tx: unknown, record: unknown) => logged(record),
	...(await import("#lib/server/activity/standing.ts")),
}));
vi.mock("#lib/orders/server/hooks.ts", () => ({
	orderCreated: async () => {},
	OrderRefused: class extends Error {},
	saveOrderParts: (change: unknown) => parts(change),
	saveUnitParts: async () => {},
}));

vi.mock("#lib/server/db/index.ts", async () => {
	const { openOrderFixture } = await import("./order-fixture.test-support.ts");
	return openOrderFixture(`
		insert into customer values (1, 'north'), (3, 'south');
		insert into engineer (id, organization_id, name) values (1, 'north', 'Eli'), (2, 'south', 'Sam');
		insert into equipment values (10, 'north', 1), (12, 'south', 3);
	`);
});

const tenant = (organizationId: string, roles = ["member"]): Tenant => ({
	organizationId,
	name: organizationId,
	slug: organizationId,
	roles,
	modules: [],
});

beforeEach(async () => {
	locals.user = { id: "u1", name: "Jo" };
	locals.tenant = tenant("north");
	logged.mockClear();
	parts.mockClear();
	await db.delete(orderRequest);
	await db.delete(orderUnit);
	await db.delete(order);
});

/** A breakdown reported by the customer's contact Cas, in North. */
async function reported() {
	locals.user = { id: "c1", name: "Cas" };
	locals.tenant = tenant("north", ["customer"]);
	const created = await db.transaction((tx) =>
		requestOrder(tx, {
			customerId: 1,
			units: [10],
			type: "breakdown",
			priority: "urgent",
			description: "Deur gaat niet open",
		}),
	);
	locals.user = { id: "u1", name: "Jo" };
	locals.tenant = tenant("north");
	logged.mockClear();
	parts.mockClear();
	return created;
}

const stored = async (id: number) => {
	const [found] = await db
		.select({
			status: order.status,
			engineerId: order.engineerId,
			scheduledFor: order.scheduledFor,
			decidedAt: orderRequest.decidedAt,
			decidedBy: orderRequest.decidedBy,
			reporterName: orderRequest.reporterName,
			rejectionReason: orderRequest.rejectionReason,
		})
		.from(order)
		.leftJoin(orderRequest, eq(orderRequest.orderId, order.id))
		.where(eq(order.id, id));
	return found;
};

/** The reasons a change was refused for, or its HTTP status. */
async function refusal(change: () => Promise<unknown>) {
	try {
		await change();
	} catch (error) {
		if (error instanceof Refused) return error.problems.map((problem) => problem.message);
		if (isHttpError(error)) return error.status;
		throw error;
	}
	return [];
}

describe("a customer's report", () => {
	test("is a new order awaiting acceptance, with who reported it", async () => {
		const { id } = await reported();
		expect(await stored(id)).toMatchObject({
			status: "awaiting_acceptance",
			reporterName: "Cas",
			decidedAt: null,
		});
	});

	test("can't be given an engineer before it's accepted", async () => {
		const { id, number } = await reported();
		expect(await refusal(() => db.transaction((tx) => assignOrder(tx, id, 1)))).toEqual([
			`Accept or reject order ${number} first.`,
		]);
		expect((await stored(id)).status).toBe("awaiting_acceptance");
	});
});
