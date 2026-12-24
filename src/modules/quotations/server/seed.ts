import { asc, eq } from "drizzle-orm";

import { formatCode } from "#lib/numbering.ts";
import { customer } from "#lib/server/db/schema.ts";
import { today } from "#lib/server/db/seed/clock.ts";
import { defineSeed } from "#lib/server/db/seed/module-seed.ts";
import { toDay, toMoment } from "#lib/server/db/seed/temporal.ts";
import { material } from "#modules/materials/api/tables.server.ts";

import { numbering, type Line } from "../model.ts";
import { quotation } from "./schema.ts";

export default defineSeed({
	async run({ tx, tenants, log }) {
		const day = toDay(today);
		for (const { id: organizationId } of tenants) {
			const [client] = await tx
				.select()
				.from(customer)
				.where(eq(customer.organizationId, organizationId))
				.orderBy(asc(customer.id))
				.limit(1);
			if (!client) continue;
			const [part] = await tx
				.select()
				.from(material)
				.where(eq(material.organizationId, organizationId))
				.orderBy(asc(material.id))
				.limit(1);
			const work: Line = {
				kind: "labour",
				description: "Montage en afstelling",
				quantity: 2,
				unitPrice: 8500,
				optional: false,
				vat: 21,
				materialId: null,
			};
			const lines: Line[] = [
				work,
				{ ...work, kind: "text", description: "Voorrijkosten", quantity: 1, unitPrice: 4500 },
				{ ...work, description: "Extra veiligheidscontrole", quantity: 1, optional: true },
			];
			if (part)
				lines.unshift({
					...work,
					kind: "material",
					description: part.name,
					materialId: part.id,
					unitPrice: part.unitPrice,
					quantity: 1,
				});
			for (const [i, state] of (["sent", "draft"] as const).entries()) {
				const [row] = await tx
					.insert(quotation)
					.values({
						organizationId,
						customerId: client.id,
						recipient: client.name,
						number: formatCode(numbering, i + 1, day.year),
						version: 1,
						title: i ? "Preventief onderhoud" : "Vervanging en montage",
						lines: i ? [work] : lines,
						discount: i ? 0 : 5,
						selected: [],
						expires: day.add({ days: 21 }),
						state,
					})
					.returning();
				log([
					{
						organizationId,
						subjectType: "quotation",
						subjectId: String(row.id),
						subjectLabel: row.number,
						action: i ? "created" : "sent",
						userName: "",
						createdAt: toMoment(today),
					},
				]);
			}
		}
	},
});
