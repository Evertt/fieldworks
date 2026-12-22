/**
 * The dispatch assistant's proposal for an order a customer reported, on its page's acceptance card
 * (see `../server/triage.ts`): any office member, as accepting is.
 */
import * as v from "valibot";

import { forMembers } from "#lib/server/remote-functions.ts";

import { triageReport } from "../server/triage.ts";

/** The proposal for the tenant's order `number` (a 404 for an unknown one). */
export const getTriage = forMembers.query(v.string(), (number) => triageReport(number));
