import { and, eq, ne, sql } from "drizzle-orm";

import { accessRules } from "#lib/access/extensions.ts";
import { notificationRules } from "#lib/notifications/extensions.ts";
import { searchSources } from "#lib/search/extensions.ts";
import { rows } from "#lib/server/access/rules.ts";
import { ofCustomer, inTenant, tenantJoin, sameTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { customerManager, member } from "#lib/server/db/schema.ts";
import { contribute, defineServerModule } from "#lib/server/extensions.ts";
import { entryAbout, subjectNumber } from "#lib/server/notifications/rules.ts";

import { quotationRecords } from "./list-sql.ts";
import { quotation as q } from "./schema.ts";
export default defineServerModule("quotations", [
	contribute(searchSources, () => [
		{ section: "quotations", subject: "quotation", records: quotationRecords() },
	]),
	contribute(accessRules, () => ({
		quotation: rows(
			q,
			q.id,
			{ office: true, customer: ({ access }) => and(ofCustomer(access, q), ne(q.state, "draft"))! },
			{
				change: {
					office: true,
					customer: ({ access }) => and(ofCustomer(access, q), eq(q.state, "sent"))!,
				},
			},
		),
	})),
	contribute(notificationRules, () => [
		{
			// First match wins. Keep the general office notification as the fallback.
			id: "quotations.managed",
			audience: "office",
			category: "mine",
			where: ({ userId }) =>
				and(
					entryAbout("quotation", ["accepted", "rejected"]),
					sql`exists ${db
						.select({ id: q.id })
						.from(q)
						.innerJoin(
							customerManager,
							and(sameTenant(customerManager, q), eq(customerManager.customerId, q.customerId)),
						)
						.innerJoin(...tenantJoin(member, customerManager.memberId))
						.where(and(inTenant(q), eq(q.id, subjectNumber), eq(member.userId, userId)))}`,
				)!,
		},
		{
			id: "quotations.decisions",
			audience: "office",
			category: "reports",
			where: () => entryAbout("quotation", ["accepted", "rejected"]),
		},
		{
			id: "quotations.sent",
			audience: "customer",
			category: "reports",
			where: ({ customer }) =>
				and(
					entryAbout("quotation", ["sent"]),
					sql`exists ${db
						.select({ id: q.id })
						.from(q)
						.where(
							and(
								inTenant(q),
								eq(q.id, subjectNumber),
								eq(q.customerId, customer!.customerId),
								eq(q.state, "sent"),
							),
						)}`,
				)!,
		},
	]),
]);
