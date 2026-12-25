/**
 * What the specs of `transitionOrder()` share: a small database of the tables it touches, a made-up
 * module that records what it's asked to save (and refuses when told to), and the activity log and
 * the reporter's mail recorded rather than run. Import it before anything it mocks.
 */
import { isHttpError } from "@sveltejs/kit";
import { eq } from "drizzle-orm";
import { beforeEach, vi } from "vite-plus/test";

import { overwriteGetTimeZone } from "#lib/dates.ts";
import { type OrderStatus } from "#lib/models.ts";
import type { ModuleId } from "#lib/modules/ids.ts";
import { saving } from "#lib/orders/extensions.ts";
import type { Tenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { order, orderRequest, orderSignoff } from "#lib/server/db/schema.ts";
import { contribute, defineServerModule, type ServerModule } from "#lib/server/extensions.ts";
import { type Problem, Refused } from "#lib/server/refused.ts";

export const locals: { user?: { id: string; name: string }; tenant?: Tenant } = {};
export const logged = vi.fn();
/** What the made-up module saves of each change, and the problems it answers (none: it saves). */
export const parts = vi.fn(async (_change: unknown): Promise<Problem[] | undefined> => undefined);
// The made-up module instead of the ones in `src/modules` (see `hooks.spec.ts`).
const registry = vi.hoisted(() => ({ modules: [] as ServerModule[] }));
vi.mock("#lib/server/modules/hooks.gen.ts", () => ({
	generatedServerModules: () => registry.modules,
}));

vi.mock("$app/server", () => ({ getRequestEvent: () => ({ locals }) }));
vi.mock("#lib/server/activity/index.ts", () => ({
	recordActivity: (_tx: unknown, record: unknown) => logged(record),
}));
// What the reporter is told of each move (the mail itself: `customer-notifications.spec.ts`).
export const told = vi.fn();
vi.mock("#lib/orders/server/reporter-mail.ts", async (importOriginal) => ({
	...(await importOriginal<object>()),
	tellReporter: (orderId: number, update: string) => told(orderId, update),
}));

vi.mock("#lib/server/db/index.ts", async () => {
	const { openOrderFixture } = await import("./order-fixture.test-support.ts");
	return openOrderFixture(`
		insert into engineer (id, organization_id, name, active, user_id) values
			(1, 'north', 'Eli', 1, 'e1'), (2, 'south', 'Sam', 1, null), (3, 'north', 'Ina', 0, null),
			(4, 'north', 'Noa', 1, 'e4');
	`);
});

registry.modules = [
	defineServerModule("spy" as ModuleId, [contribute(saving, (change) => parts(change))]),
];

export const tenant = (organizationId: string, roles = ["member"]): Tenant => ({
	organizationId,
	name: organizationId,
	slug: organizationId,
	roles,
	modules: ["spy"],
});

overwriteGetTimeZone(() => "Europe/Amsterdam");

beforeEach(async () => {
	locals.user = { id: "u1", name: "Jo" };
	locals.tenant = tenant("north");
	logged.mockClear();
	told.mockClear();
	parts.mockClear();
	parts.mockImplementation(async () => undefined);
	await db.delete(orderSignoff);
	await db.delete(orderRequest);
	await db.delete(order);
});

let numbers = 0;

/** An order of North's (or `organizationId`'s) in `status`. */
export async function orderIn(
	status: OrderStatus,
	{
		organizationId = "north",
		completedAt = null as Temporal.Instant | null,
		engineerId = null as number | null,
	}: {
		organizationId?: string;
		completedAt?: Temporal.Instant | null;
		engineerId?: number | null;
	} = {},
) {
	const number = `O-${++numbers}`;
	const [created] = await db
		.insert(order)
		.values({
			organizationId,
			number,
			customerId: 1,
			type: "repair",
			status,
			priority: "normal",
			description: "Deur klemt",
			completedAt,
			engineerId,
		})
		.returning({ id: order.id, number: order.number });
	return created;
}

export const stored = async (id: number) =>
	(
		await db
			.select({
				status: order.status,
				completedAt: order.completedAt,
				engineerId: order.engineerId,
				scheduledFor: order.scheduledFor,
			})
			.from(order)
			.where(eq(order.id, id))
	)[0];

/** The reasons a move was refused for, its HTTP status, or what else it threw. */
export async function refusal(move: () => Promise<unknown>) {
	try {
		await move();
	} catch (error) {
		if (error instanceof Refused) return error.problems.map((problem) => problem.message);
		if (isHttpError(error)) return error.status;
		// Anything else is no refusal the caller can show.
		return { thrown: String(error) };
	}
	return [];
}

/** A breakdown a customer's contact (Cas) reported in the portal, awaiting acceptance. */
export async function reported() {
	const created = await orderIn("awaiting_acceptance");
	await db
		.insert(orderRequest)
		.values({ orderId: created.id, organizationId: "north", userId: "c1", reporterName: "Cas" });
	return created;
}

export const decision = async (id: number) =>
	(
		await db
			.select({
				decidedAt: orderRequest.decidedAt,
				decidedBy: orderRequest.decidedBy,
				rejectionReason: orderRequest.rejectionReason,
			})
			.from(orderRequest)
			.where(eq(orderRequest.orderId, id))
	)[0];

/** Makes the requests the engineer's: Eli de Vries's account, linked to engineer 1 (Eli). */
export function asEngineer(userId = "e1", name = "Eli de Vries") {
	locals.user = { id: userId, name };
	locals.tenant = tenant("north", ["engineer"]);
}

export const signoff = {
	signerName: "Mo Visser",
	signature: "data:image/png;base64,mo",
	engineerSignature: "data:image/png;base64,eli",
};

export const storedSignoff = async (orderId: number) =>
	(await db.select().from(orderSignoff).where(eq(orderSignoff.orderId, orderId)))[0];
