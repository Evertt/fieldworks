import { expect, test } from "vite-plus/test";

import { createInvoice, getInvoice } from "#modules/invoices/invoices.remote.ts";
import { completeWork } from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import { saveTravelDay } from "#unit/lib/orders/server/travel.test-support.ts";
import { as, data, north, rows, submit } from "#unit/lib/server/harness/index.ts";
import { drawn } from "#unit/signature.test-support.ts";

test("correcting actual travel for Hours leaves the customer's draft invoice and its current order costs unchanged", async () => {
	await rows(
		"insert or replace into charge_settings(organization_id,travel,distance) values('org-north',6000,45)",
	);
	const { bosch } = await saveTravelDay("2033-03-07");
	const { id, customerId } = bosch.order;
	expect(
		await as(north.engineer, () =>
			submit(completeWork, {
				id: String(id),
				engineerSignature: drawn,
				signature: drawn,
				signerName: "Robin",
			}),
		),
	).toMatchObject({ status: 200 });
	const draft = await as(north.member, () =>
		submit(createInvoice, { customerId: String(customerId), orderIds: [String(id)], items: [] }),
	);
	expect(draft.status).toBe(303);
	const invoiceNumber = decodeURIComponent(draft.location!.split("/").at(-1)!);
	const load = () => as(north.member, () => data(getInvoice, invoiceNumber));
	const before = await load();
	expect(before.changed).toEqual([]);
	await rows(
		`insert into workforce_journey(organization_id,engineer_id,day,entry_id,entry_organization_id,leg,minutes,distance,source)
		select organization_id,engineer_id,day,id,organization_id,'back',22,11,'manual' from order_time where order_id=?`,
		[id],
	);
	expect(await load()).toEqual(before);
});
