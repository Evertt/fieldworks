/**
 * The SQL of the automations module's column in the orders list (see
 * `../../columns/orders.list.columns.ts`): the last of the tenant's own statuses an order got.
 */
import { asc, sql } from "drizzle-orm";

import { inTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { anyOf, columnSql, nocase, parseIds } from "#lib/server/lists/index.ts";

import { type OwnStatus, ownStatus } from "../../columns/orders.list.columns.ts";
import { currentStatus } from "../progress.ts";
import { progressStatus } from "../schema.ts";

export default [
	columnSql(ownStatus, () => {
		const status = currentStatus(progressStatus.id);
		return {
			value: currentStatus(
				sql`json_object('name', ${progressStatus.name}, 'tone', ${progressStatus.tone})`,
			).mapWith((text: string): OwnStatus => JSON.parse(text)),
			// In the tenant's order of them.
			sort: currentStatus(progressStatus.position),
			nullsLast: true,
			filter: (ids) => anyOf(status, ids),
			facet: status,
			// Also those switched off: orders still have them.
			records: {
				from: (fields) => db.select(fields).from(progressStatus).$dynamic(),
				scope: () => inTenant(progressStatus),
				value: progressStatus.id,
				label: progressStatus.name,
				search: [progressStatus.name],
				sort: [asc(progressStatus.position), nocase(progressStatus.name)],
				parse: parseIds,
			},
		};
	}),
];
