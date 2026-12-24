import { expect, test, vi } from "vite-plus/test";

import { currentDay } from "#lib/dates.ts";
import { notificationTray } from "#lib/server/notifications/index.ts";
import { totals } from "#modules/quotations/model.ts";
import {
	getQuotationList,
	getQuotation,
	getMyQuotations,
	getQuotations,
	saveQuotation,
	sendQuotation,
	decideQuotation,
} from "#modules/quotations/quotations.remote.ts";
import {
	as,
	north,
	shltr,
	south,
	call,
	data,
	submit,
	rows,
	value,
} from "#unit/lib/server/harness/index.ts";
import { drawn } from "#unit/signature.test-support.ts";
const mail = vi.hoisted(() => vi.fn(async () => true));
vi.mock("#lib/server/mail/send.ts", () => ({ sendMail: mail }));
/** What the send dialog posts of an offer, as the office sees it now. */
const shown = async (id: number) => {
	const { items, clients } = await as(north.member, () => data(getQuotations));
	const offer = items.find((one) => one.id === id)!;
	return {
		id: String(id),
		version: String(offer.logVersion),
		address: clients.find((one) => one.id === offer.customerId)!.email,
	};
};
const today = currentDay();
const sign = (id: number, answer = "accept") => ({
	id: String(id),
	answer,
	signer: "Test",
	signature: drawn,
	choices: [{ index: "1", include: true }],
});
const line = {
	kind: "labour",
	description: "Installation",
	quantity: 1.5,
	unitPrice: 85,
	vat: 21,
	materialId: "",
};
const make = async () => {
	const { clients, catalog } = await as(north.member, () => data(getQuotations));
	const customerId = String(
		await value("select min(id) from customer where organization_id='org-north'"),
	);
	expect(clients.some((c) => String(c.id) === customerId)).toBe(true);
	return {
		previous: "",
		version: "0",
		customerId,
		title: "Motor",
		discount: 10,
		expires: today.add({ days: 2 }).toString(),
		lines: [
			line,
			{
				...line,
				quantity: 1,
				kind: "material",
				materialId: String(catalog[0].id),
				description: "Spare",
				optional: true,
				vat: 9,
			},
		],
	};
};
test("cent rounding per discounted line, with optional items only on selection", () => {
	const l = {
		...line,
		kind: "labour" as const,
		unitPrice: 8500,
		optional: false,
		materialId: null,
	};
	expect(totals([l, { ...l, optional: true }], 10, [])).toEqual({
		net: 11475,
		vat: 2410,
		total: 13885,
	});
	expect(totals([{ ...l, quantity: 1, unitPrice: 50, optional: true, vat: 9 }], 0, [0])).toEqual({
		net: 50,
		vat: 5,
		total: 55,
	});
});
test("a replacement closes the old link and a signed version creates one priced order", async () => {
	const input = await make();
	const save = async (previous?: number) => {
		const { id = "", version = "0" } = previous ? await shown(previous) : {};
		return as(north.member, () => submit(saveQuotation, { ...input, previous: id, version }));
	};
	const office = () => as(north.member, () => data(getQuotations));
	const portal = () => as(north.customer, () => data(getMyQuotations));
	const send = async (id: number) => {
		const input = await shown(id);
		return as(north.member, () => submit(sendQuotation, input));
	};
	expect((await save()).status).toBe(200);
	const first = (await office()).items[0];
	expect((await portal()).some((o) => o.id === first.id)).toBe(false);
	expect((await send(first.id)).status).toBe(200);
	expect(mail).toHaveBeenCalledWith(
		expect.objectContaining({
			text: expect.stringContaining("/quotations/portal#offer-" + first.id),
		}),
	);
	expect(JSON.stringify(await as(north.customer, () => notificationTray("customer")))).toContain(
		first.number,
	);
	expect((await save(first.id)).status).toBe(200);
	const second = (await office()).items[0];
	expect(second).toMatchObject({ number: first.number, version: 2 });
	expect((await as(north.customer, () => submit(decideQuotation, sign(first.id)))).status).toBe(
		400,
	);
	expect((await send(second.id)).status).toBe(200);
	expect((await as(shltr.customer, () => submit(decideQuotation, sign(second.id)))).status).toBe(
		404,
	);
	const decide = () => as(north.customer, () => submit(decideQuotation, sign(second.id)));
	expect((await decide()).status).toBe(200);
	expect((await decide()).status).toBe(400);
	const accepted = (await office()).items[0];
	// The demo owner manages this customer. Keep the existing bell for the rest of the office.
	const decisions = (await as(north.owner, () => notificationTray("office"))).entries.filter(
		(e) =>
			e.subject.type === "quotation" &&
			e.subject.label === accepted.number &&
			e.action === "accepted",
	);
	expect(decisions.map((e) => e.category)).toEqual(["mine"]);
	const elsewhere = (await as(shltr.owner, () => notificationTray("office"))).entries;
	expect(elsewhere.some((e) => e.id === decisions[0].id)).toBe(false);
	const { items } = await as(north.member, () => data(getQuotationList));
	const matches = items.filter((row) => row.number === accepted.number);
	expect(matches).toMatchObject([
		{
			state: "accepted",
			total: totals(accepted.lines, accepted.discount, accepted.selected).total,
		},
	]);
	expect(matches[0]).not.toHaveProperty("signature");
	expect(matches[0]).not.toHaveProperty("lines");
	expect((await as(north.member, () => data(getQuotation, accepted.number))).items).toHaveLength(2);
	expect((await as(shltr.member, () => call(getQuotation, accepted.number))).status).toBe(404);
	expect((await portal()).find((row) => row.id === accepted.id)).not.toHaveProperty("orderId");
	expect(accepted).toMatchObject({ state: "accepted", signature: drawn, selected: [1] });
	expect(
		await rows(
			'select status, labor_hours, unit_price from "order" o join order_line l on o.id=l.order_id where o.customer_reference=? and o.organization_id=?',
			[first.number, "org-north"],
		),
	).toEqual([{ status: "quote", labor_hours: 0, unit_price: 8500 }]);
	expect(JSON.stringify(await as(north.member, () => notificationTray("office")))).toContain(
		first.number,
	);
});
test("an offer is sent and edited only as it was shown, whichever change comes first", async () => {
	const input = await make();
	const created = await as(north.member, () => submit(saveQuotation, input));
	expect(created.status).toBe(200);
	const id = await value<number>("select max(id) from quotation where organization_id='org-north'");
	const stored = () => rows("select state, lines from quotation where id=?", [id]);
	const edit = (who: typeof north.member, version: string, unitPrice: number) =>
		as(who, () =>
			submit(saveQuotation, {
				...input,
				previous: String(id),
				version,
				lines: [{ ...line, unitPrice }],
			}),
		);
	const send = (posted: Awaited<ReturnType<typeof shown>>) =>
		as(north.member, () => submit(sendQuotation, posted));
	const refused = (message: RegExp) => ({
		status: 400,
		issues: [{ name: "version", message: expect.stringMatching(message) }],
	});
	mail.mockClear();

	// Another planner's price, after both opened the offer: neither the old confirmation nor the old
	// form goes through.
	const seen = await shown(id);
	expect((await edit(north.admin, seen.version, 5000)).status).toBe(200);
	const before = await stored();
	expect(await send(seen)).toMatchObject(refused(/^Changed by .*lines/));
	expect(await edit(north.member, seen.version, 1)).toMatchObject(refused(/^Changed by .*lines/));

	// The customer's address changed since.
	const { address } = seen;
	await rows("update customer set email='elsewhere@example.org' where id=?", [input.customerId]);
	expect(await send({ ...(await shown(id)), address })).toMatchObject(refused(/changed since/));
	expect(await stored()).toEqual(before);
	expect(mail).not.toHaveBeenCalled();

	// As it is now it goes out, to that address, and once.
	const now = await shown(id);
	expect(await send(now)).toMatchObject({ status: 200, data: true });
	expect(mail).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({ to: "elsewhere@example.org" }),
	);
	expect(await send(now)).toMatchObject(refused(/another tab/));
	// Sending comes first: an older form doesn't replace what the customer has.
	expect(await edit(north.admin, now.version, 2)).toMatchObject(refused(/^Changed by/));

	// Published, though its mail failed or there is no mail server: they hear it.
	mail.mockResolvedValueOnce(false);
	expect(await send(await shown(id))).toMatchObject({ status: 200, data: false });
	mail.mockRejectedValueOnce(new Error("offline"));
	expect(await send(await shown(id))).toMatchObject({ status: 200, data: false });
	expect(await stored()).toMatchObject([{ state: "sent" }]);
	await rows("update customer set email=? where id=?", [address, input.customerId]);
});
test("isolation, invalid expiry, refusal and no order on decline", async () => {
	const input = await make();
	expect((await as(south.member, () => call(getQuotations))).status).toBe(404);
	expect(
		(
			await as(north.member, () =>
				submit(saveQuotation, { ...input, expires: today.subtract({ days: 1 }).toString() }),
			)
		).status,
	).toBe(400);
	const foreign = String(
		await value("select min(id) from material where organization_id='org-shltr'"),
	);
	expect(
		(
			await as(north.member, () =>
				submit(saveQuotation, { ...input, lines: [{ ...input.lines[1], materialId: foreign }] }),
			)
		).status,
	).toBe(400);
	const sent = (await as(north.customer, () => data(getMyQuotations))).find(
		(o) => o.state === "sent",
	)!;
	expect(
		(
			await as(shltr.member, () =>
				submit(sendQuotation, { id: String(sent.id), version: "0", address: "" }),
			)
		).status,
	).toBe(404);
	expect(
		(await as(north.customer, () => submit(decideQuotation, sign(sent.id, "decline")))).status,
	).toBe(200);
	expect(await value("select order_id from quotation where id=?", [sent.id])).toBeNull();
});
