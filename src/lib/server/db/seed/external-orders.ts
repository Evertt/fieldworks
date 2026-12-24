/** Extra orders for a module's demo, after the generator has placed all its customers and units. */
import { and, eq, sql } from "drizzle-orm";

import type { OrderStatus } from "#lib/models.ts";
import { formatCode } from "#lib/numbering.ts";
import { photoPrefix } from "#lib/server/files/keys.ts";

import {
	customer,
	customerSite,
	engineer,
	order,
	orderRequest,
	orderSignoff,
	orderPhoto,
} from "../schema.ts";
import { addDays, HOUR, now, today } from "./clock.ts";
import type { SeedTransaction } from "./module-seed.ts";
import { generateShltrSignoffs } from "./shltr/signoffs.ts";
import { toMoment } from "./temporal.ts";
import { solidPng } from "./unit-story.ts";

export async function demoJobs(tx: SeedTransaction, organizationId: string, name: string) {
	const [counts] = await tx
		.select({ orders: sql<number>`count(*)` })
		.from(order)
		.where(eq(order.organizationId, organizationId));
	const [clients] = await tx
		.select({ n: sql<number>`count(*)` })
		.from(customer)
		.where(eq(customer.organizationId, organizationId));
	const [owner] = await tx
		.insert(customer)
		.values({
			organizationId,
			code: formatCode("customer", clients.n + 1),
			name,
			city: "Ede",
			country: "Netherlands",
			segment: "small_business",
			contactName: "Noor Smits",
			email: "noor@werkplaats.example",
			phone: "0318000000",
		})
		.returning();
	const [site] = await tx
		.insert(customerSite)
		.values({
			organizationId,
			customerId: owner.id,
			name: "Werkplaats",
			city: owner.city,
			country: owner.country,
			address: "Werkplaatsweg 8",
		})
		.returning();
	const [fitter] = await tx
		.select()
		.from(engineer)
		.where(and(eq(engineer.organizationId, organizationId), eq(engineer.active, true)))
		.limit(1)
		.offset(1);
	let sequence = counts.orders;
	return {
		owner,
		site,
		async add(
			description: string,
			status: OrderStatus,
			request?: { reporterName: string; rejectionReason: string | null },
		) {
			const planned =
				status !== "quote" && status !== "awaiting_acceptance" && status !== "cancelled";
			const done = status === "completed";
			// One after the other through the working day, whatever hour the seed runs at.
			const slot = new Date(today.getTime() + (8 + (sequence % 5) * 2) * HOUR);
			const [job] = await tx
				.insert(order)
				.values({
					organizationId,
					customerId: owner.id,
					number: formatCode("order", ++sequence),
					type: "repair",
					description,
					status,
					priority: "normal",
					createdAt: toMoment(addDays(now, -3)),
					scheduledFor: planned ? toMoment(addDays(slot, done ? -1 : 0)) : null,
					engineerId: planned ? fitter.id : null,
					laborHours: done ? 2.5 : 0,
					completedAt: done ? toMoment(now) : null,
				})
				.returning();
			if (request)
				await tx.insert(orderRequest).values({
					organizationId,
					orderId: job.id,
					...request,
					decidedAt: status === "awaiting_acceptance" ? null : toMoment(addDays(now, -2)),
				});
			if (!done) return { job };
			const [signed] = generateShltrSignoffs([{ ...job, completedAt: now }], [owner], [fitter]);
			const { orderId, ...signoff } = signed;
			await tx
				.insert(orderSignoff)
				.values({ organizationId, orderId, ...signoff, signedAt: toMoment(now) });
			const bytes = solidPng(160, 120, [80, 125, 155]);
			const objectKey = photoPrefix(organizationId) + "seed-external-" + job.number + ".png";
			const [photo] = await tx
				.insert(orderPhoto)
				.values({
					organizationId,
					orderId,
					position: 0,
					objectKey,
					contentType: "image/png",
					size: bytes.byteLength,
				})
				.returning();
			return {
				job,
				file: { bytes, objectKey },
				result: {
					hours: job.laborHours,
					photos: [photo.id],
					signoff: { ...signoff, signedAt: toMoment(now).toString() },
				},
			};
		},
	};
}
