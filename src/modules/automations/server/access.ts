/**
 * Who may read and change the automations module's records (`#lib/server/access/`, contributed in
 * `index.ts`). The office reads the statuses and automations, a manager changes them. A status an
 * order got is part of the order: its customer reads those meant for customers. What an automation
 * did is the office's.
 */
import { and, eq, sql } from "drizzle-orm";

import { type AccessRule, partOf, rows } from "#lib/server/access/rules.ts";
import { tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";

import type { automationSubjects } from "../activity.ts";
import { automation, automationRun, orderProgress, progressStatus } from "./schema.ts";

/** The status it gives is one customers see. */
const forCustomers = () =>
	sql`exists ${db
		.select({ id: progressStatus.id })
		.from(progressStatus)
		.where(
			and(
				tenantJoin(progressStatus, orderProgress.statusId)[1],
				eq(progressStatus.customers, true),
			),
		)}`;

const nobody = () => sql`0`;

export const automationAccess = {
	progress_status: rows(
		progressStatus,
		progressStatus.id,
		{ office: true, engineer: true },
		{ change: "manager" },
	),
	automation: rows(automation, automation.id, { office: true }, { change: "manager" }),
	order_progress: partOf("order", orderProgress, orderProgress.orderId, { customer: forCustomers }),
	automation_run: partOf("order", automationRun, automationRun.orderId, {
		engineer: nobody,
		customer: nobody,
	}),
} satisfies Record<keyof typeof automationSubjects, AccessRule>;
