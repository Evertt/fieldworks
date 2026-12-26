/**
 * Work done in a tenant that isn't the request's own: the system's (`asSystem()`, `./system.ts`), a
 * developer's (`asDeveloperIn()`, `#lib/server/bug-reports/developers.ts`) or what a push message tells
 * its reader (`asSubscriber()`, `#lib/server/push/subscriber.ts`). `requireUser()`,
 * `requireTenant()` and `perRequest()` answer for the run instead of the request. `startRun()` checks
 * nobody's rights, so it isn't in the barrel, and only those three may import it (`developers.spec.ts`).
 */
import { AsyncLocalStorage } from "node:async_hooks";

import type { User } from "better-auth";

import type { Tenant } from "./session.ts";

interface Run {
	user: User;
	tenant: Tenant;
}

const runs = new AsyncLocalStorage<Run>();

export const startRun = <T>(run: Run, work: () => T): T => runs.run({ ...run }, work);

/** The run this code is part of, if any: an object of its own for each. */
export const currentRun = () => runs.getStore();
