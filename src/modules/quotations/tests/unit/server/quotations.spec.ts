import { expect, test, vi } from "vite-plus/test";

import { toListQuery, whereOf } from "#lib/components/data-table/list-definition.ts";
import { parseTableUrl } from "#lib/components/data-table/url-state.ts";
import { currentDay } from "#lib/dates.ts";
import { notificationTray } from "#lib/server/notifications/index.ts";
import {
	getQuotationFacets,
	getQuotationList,
} from "#modules/quotations/list/quotations-list.remote.ts";
import { quotationsList } from "#modules/quotations/list/quotations-list.ts";
import { totals } from "#modules/quotations/model.ts";
import {
	getMyQuotation,
	getEarlierQuotations,
	getQuotation,
	getMyQuotations,
	getQuotationChoices,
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
/** An offer as the office sees it on its page. */
const offerOf = async (id: number) => {
	const number = await value<string>("select number from quotation where id=?", [id]);
	const { items } = await as(north.member, () => data(getQuotation, number));
	return items.find((one) => one.id === id)!;
};
/** What the send dialog posts of an offer, as the office sees it now. */
const shown = async (id: number) => {
	const offer = await offerOf(id);
	return { id: String(id), version: String(offer.logVersion), address: offer.email };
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
	const { clients, catalog } = await as(north.member, () => data(getQuotationChoices));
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
/** The list's query for a URL, as its page asks it. */
const listed = (search = "") =>
	toListQuery(quotationsList, parseTableUrl(new URLSearchParams(search), quotationsList.urlSpec));

test("a replacement closes the old link and a signed version creates one priced order", async () => {
	const input = await make();
	const save = async (previous?: number) => {
		const { id = "", version = "0" } = previous ? await shown(previous) : {};
		return as(north.member, () => submit(saveQuotation, { ...input, previous: id, version }));
	};
	const newest = async () =>
		offerOf(await value("select max(id) from quotation where organization_id='org-north'"));
	const portal = () => as(north.customer, () => data(getMyQuotations));
	const send = async (id: number) => {
		const input = await shown(id);
		return as(north.member, () => submit(sendQuotation, input));
	};
	expect((await save()).status).toBe(200);
	const first = await newest();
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
	const second = await newest();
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
	const accepted = await newest();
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
	const { rows: items } = await as(north.member, () => data(getQuotationList, listed()));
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
	// Answered: no longer among those that await an answer, but the mailed link's id still opens it,
	// as it does the version it replaced; nobody else's, nor a draft.
	expect((await portal()).some((row) => row.id === accepted.id)).toBe(false);
	const mine = (id: number) => as(north.customer, () => call(getMyQuotation, id));
	const signed = await as(north.customer, () => data(getMyQuotation, accepted.id));
	expect(signed).toMatchObject({ state: "accepted", signature: drawn });
	expect(signed).not.toHaveProperty("orderId");
	expect((await mine(first.id)).status).toBe(200);
	expect((await as(shltr.customer, () => call(getMyQuotation, accepted.id))).status).toBe(404);
	const { offers } = await as(north.customer, () => data(getEarlierQuotations, {}));
	expect(offers.slice(0, 2)).toMatchObject([
		{ id: second.id, state: "accepted", total: matches[0].total },
		{ id: first.id, state: "replaced" },
	]);
	expect(offers[0]).not.toHaveProperty("signature");
	const theirs = await as(shltr.customer, () => data(getEarlierQuotations, {}));
	expect(theirs.offers.some((offer) => offer.id === second.id)).toBe(false);
	expect((await save()).status).toBe(200);
	expect((await mine((await newest()).id)).status).toBe(404);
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
	expect((await as(south.member, () => call(getQuotationChoices))).status).toBe(404);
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

test("the list totals, filters and pages in the database what totals() says", async () => {
	const kinds = ["labour", "text"] as const;
	// Spread over the values that round: hundredths of a unit, half cents, discounts and rates.
	const offers = Array.from({ length: 120 }, (_, n) => ({
		number: `SQL-${String(n).padStart(3, "0")}`,
		discount: (n * 7) % 101,
		selected: n % 3 ? [1] : [],
		lines: Array.from({ length: (n % 4) + 1 }, (_, i) => ({
			kind: kinds[i % 2],
			description: "Work",
			materialId: null,
			quantity: ((n * 37 + i * 29) % 1000) / 100 + 0.29,
			unitPrice: (n * 113 + i * 57) % 9999,
			vat: [0, 9, 21][(n + i) % 3],
			optional: i % 2 === 1,
		})),
	}));
	for (const [n, { number, discount, selected, lines }] of offers.entries()) {
		await rows(
			`insert into quotation(organization_id,number,version,customer_id,recipient,title,expires,state,lines,discount,selected)
			select organization_id, ?, 1, id, name, 'In SQL', ?, ?, ?, ?, ? from customer where organization_id='org-north' order by id limit 1`,
			[
				number,
				today.add({ days: n % 2 ? 5 : -1 }).toString(),
				n % 5 ? "sent" : "draft",
				JSON.stringify(lines),
				discount,
				JSON.stringify(selected),
			],
		);
	}
	const list = (search: string) =>
		as(north.member, () => data(getQuotationList, listed(`q=in sql&${search}`)));
	const first = await list("sort=number");
	expect(first.rowCount).toBe(120);
	const all = [...first.rows];
	while (all.length < first.rowCount) {
		const pageIndex = all.length / first.query.pageSize;
		const next = await as(north.member, () =>
			data(getQuotationList, { ...first.query, pageIndex }),
		);
		all.push(...next.rows);
	}
	expect(all.map(({ number, total }) => [number, total])).toEqual(
		offers.map(({ number, lines, discount, selected }) => [
			number,
			totals(lines, discount, selected).total,
		]),
	);
	const some = all[7];
	expect(
		(await list(`total=${some.total / 100}..${some.total / 100}`)).rows.map((row) => row.number),
	).toContain(some.number);

	// Sent and past its last day is expired, in the filter, the counts and the rows alike.
	const expired = offers.filter((_, n) => n % 5 && n % 2 === 0).length;
	const facets = await as(north.member, () =>
		data(getQuotationFacets, whereOf(listed("q=in sql"))),
	);
	expect(facets.state).toEqual({ draft: 24, expired, sent: 96 - expired });
	const past = await list("state=expired");
	expect(past.rowCount).toBe(expired);
	expect(past.rows.every((row) => row.state === "expired")).toBe(true);
	// By the customer's code too, alone or with their name, but not by another's.
	const [own, other] = await rows<{ code: string; name: string }>(
		"select code, name from customer where organization_id='org-north' order by id limit 2",
	);
	const byCustomer = async (words: string) =>
		(
			await as(north.member, () =>
				data(getQuotationList, listed(`q=${encodeURIComponent(`in sql ${words}`)}`)),
			)
		).rowCount;
	expect(await byCustomer(own.code)).toBe(120);
	expect(await byCustomer(`${own.name} ${own.code}`)).toBe(120);
	expect(await byCustomer(other.code)).toBe(0);
	const foreign = await as(shltr.owner, () => data(getQuotationList, listed("q=in sql")));
	expect(foreign.rowCount).toBe(0);
});

test("the portal lists a customer's earlier offers a page at a time", async () => {
	const seen: number[] = [];
	let before: number | undefined;
	for (;;) {
		const page = await as(north.customer, () => data(getEarlierQuotations, { before }));
		expect(page.offers.length).toBeLessThanOrEqual(20);
		seen.push(...page.offers.map((offer) => offer.id));
		if (page.older === null) break;
		before = page.older;
	}
	expect(seen).toEqual([...new Set(seen)].toSorted((a, b) => b - a));
	expect(seen).toHaveLength(
		await value(
			`select count(*) from quotation where state <> 'draft' and (state <> 'sent' or expires < ?)
			and customer_id = (select customer_id from quotation where id = ?)`,
			[today.toString(), seen[0]],
		),
	);
});
