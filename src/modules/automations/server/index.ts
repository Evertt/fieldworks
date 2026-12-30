/**
 * The automations module's contributions to the core's hooks (see `#lib/server/extensions.ts`): an
 * order made or moved sets its automations off (`orders.created`, `orders.saving`), and the daily
 * run those of a date (`jobs.daily`); an open order's own status shows beside its lifecycle's
 * where it needs attention (`orders.tag`); and an automation's alert rings the office's bell.
 */
import { and, sql } from "drizzle-orm";

import { accessRules } from "#lib/access/extensions.ts";
import { daily } from "#lib/jobs/extensions.ts";
import { isOpenOrder } from "#lib/models.ts";
import { type NotificationRule, notificationRules } from "#lib/notifications/extensions.ts";
import { created, statusChange, type OrderTag, saving, tag } from "#lib/orders/extensions.ts";
import { idInTenant, inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { order } from "#lib/server/db/schema.ts";
import { contribute, defineServerModule } from "#lib/server/extensions.ts";
import { entryAbout } from "#lib/server/notifications/rules.ts";

import { automationAccess } from "./access.ts";
import { queue, runDates } from "./engine.ts";
import { orderProgress, progressStatus } from "./schema.ts";

/** What an occasion of an order's step is told apart by: each move is one. */
const once = () => crypto.randomUUID();

export default defineServerModule("automations", [
	contribute(accessRules, () => automationAccess),
	contribute(created, async ({ tx, order: { id } }) => {
		const [made] = await tx
			.select({ status: order.status })
			.from(order)
			.where(idInTenant(order, id));
		await queue(tx, id, { trigger: "order", status: made.status, key: once() });
	}),
	contribute(saving, async (change) => {
		// Undo and voiding an invoice put an order back in a status it had: nothing was done to it.
		if (change.kind === "undo") return;
		if (change.kind === "decision" && change.verb === "uninvoice") return;
		const move = statusChange(change);
		if (move)
			await queue(change.tx, change.order.id, { trigger: "order", status: move.to, key: once() });
	}),
	contribute(daily, runDates),
	contribute(tag, async ({ orders }) => {
		const open = orders.filter(({ status }) => isOpenOrder(status)).map(({ id }) => id);
		const tags = new Map<number, OrderTag[]>();
		if (!open.length) return tags;
		const latest = await db
			.select({
				orderId: orderProgress.orderId,
				name: progressStatus.name,
				tone: progressStatus.tone,
				note: orderProgress.note,
				id: sql<number>`max(${orderProgress.id})`,
			})
			.from(orderProgress)
			.innerJoin(...tenantJoin(progressStatus, orderProgress.statusId))
			.where(and(inTenant(orderProgress), inList(orderProgress.orderId, open)))
			.groupBy(orderProgress.orderId);
		for (const { orderId, name, tone, note } of latest) {
			if (tone !== "warning" && tone !== "danger") continue;
			tags.set(orderId, [{ label: name, tone, ...(note && { detail: note }) }]);
		}
		return tags;
	}),
	contribute(notificationRules, (): NotificationRule[] => [
		{
			id: "automations.alerts",
			audience: "office",
			category: "alerts",
			where: () => entryAbout("automation_run", ["alerted"]),
		},
	]),
]);
