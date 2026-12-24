import { expect, test, vi } from "vite-plus/test";

import { lineAmount } from "#lib/amounts.ts";
import { toListQuery, whereOf } from "#lib/components/data-table/list-definition.ts";
import { parseTableUrl } from "#lib/components/data-table/url-state.ts";
/** Buying materials on the seeded demo database: a draft, ordering it, taking it in, and tenancy. */
import {
	getPurchaseFacets,
	getPurchases,
	getPurchaseSupplierOptions,
} from "#modules/purchasing/list/purchases-list.remote.ts";
import { purchasesList } from "#modules/purchasing/list/purchases-list.ts";
import { receiptBatches } from "#modules/purchasing/model.ts";
import {
	callOffPurchase,
	getMaterialSales,
	getPurchase,
	getPurchaseChoices,
	getToReorder,
	orderPurchase,
	receiveGoods,
	storePurchase,
	storeSupplier,
} from "#modules/purchasing/purchasing.remote.ts";
import {
	as,
	call,
	data,
	north,
	organizationId,
	rows,
	shltr,
	south,
	submit,
	value,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";

const send = vi.hoisted(() => vi.fn(async () => true));
vi.mock("#lib/server/mail/send.ts", () => ({ sendMail: send }));

/** The form's fields left empty, as the browser sends them. */
const empty = { id: "", expectedOn: "", reference: "", remarks: "" };
const noDetails = {
	id: "",
	contactName: "",
	phone: "",
	address: "",
	postalCode: "",
	city: "",
	remarks: "",
};

/** The list's query for a URL, as its page asks it. */
const listed = (search = "") =>
	toListQuery(purchasesList, parseTableUrl(new URLSearchParams(search), purchasesList.urlSpec));

const org = organizationId("north");
/** A material in pieces with `stock` in the warehouse. */
const part = async (sku: string, stock: number) => {
	const id = await value<number>(
		"insert into material(organization_id,sku,name,unit,unit_price,stock) values(?,?,?,'pcs',100,?) returning id",
		[org, sku, sku, stock],
	);
	await rows(
		"insert into stock_movement(organization_id,material_id,quantity,kind) values(?,?,?,'opening_balance')",
		[org, id, stock],
	);
	return id;
};
const stock = (id: number) => value<number>("select stock from material where id = ?", [id]);
const supplier = async (name: string, email = "") => {
	const saved = await as(north.member, () => submit(storeSupplier, { ...noDetails, name, email }));
	expect(saved).not.toHaveProperty("issues");
	return value<number>("select id from supplier where organization_id = ? and name = ?", [
		org,
		name,
	]);
};
const draft = async (supplierId: number, materialId: number, quantity = 5) => {
	const saved = await as(north.member, () =>
		submit(storePurchase, {
			...empty,
			supplierId: String(supplierId),
			lines: [{ materialId: String(materialId), quantity, unitCost: 2.5 }],
		}),
	);
	expect(saved).not.toHaveProperty("issues");
	return value<string>(
		"select number from purchase_order where organization_id = ? order by id desc limit 1",
		[org],
	);
};
const read = (number: string) => as(north.member, () => data(getPurchase, number));

test("what's ordered comes into stock in parts, and the order is then received", async () => {
	const material = await part("BUY-1", 1);
	const number = await draft(await supplier("Parts & Co"), material);
	let { order, lines, supplier: vendor } = await read(number);
	expect(order.status).toBe("draft");
	expect(lines).toMatchObject([{ quantity: 5, received: 0, unitCost: 250 }]);

	await as(north.member, () =>
		submit(orderPurchase, {
			version: String(order.version),
			supplierVersion: String(vendor.version),
			id: String(order.id),
		}),
	);
	const nextVersion = String((await read(order.number)).order.version);
	const receive = (quantity: number) =>
		as(north.member, () =>
			submit(receiveGoods, {
				id: String(order.id),
				version: lines[0].received ? String(order.version) : nextVersion,
				lines: [{ lineId: String(lines[0].id), quantity }],
			}),
		);
	await receive(2);
	expect(await stock(material)).toBe(3);
	({ order, lines } = await read(number));
	expect([order.status, lines[0].received]).toEqual(["ordered", 2]);

	await receive(3);
	expect(await stock(material)).toBe(6);
	expect((await read(number)).order.status).toBe("received");
	expect(
		await rows(
			"select kind, quantity, note from stock_movement where material_id = ? and kind = 'receipt' order by id",
			[material],
		),
	).toEqual([
		{ kind: "receipt", quantity: 2, note: number },
		{ kind: "receipt", quantity: 3, note: number },
	]);
	// Received: nothing more comes of it.
	expect(await receive(1)).toHaveProperty("issues");
	expect(await stock(material)).toBe(6);
});

test("a material that runs low is offered until it's ordered, at who sold it last", async () => {
	const material = await part("BUY-2", 1);
	const from = await supplier("Low Stock Ltd");
	const low = async () =>
		(await as(north.member, () => data(getToReorder))).materials.find(({ id }) => id === material);
	expect(await low()).toMatchObject({ supplierId: null, stock: 1 });

	const number = await draft(from, material);
	expect(await low()).toBeUndefined();
	const { order, supplier: vendor } = await read(number);
	await as(north.member, () =>
		submit(orderPurchase, {
			version: String(order.version),
			supplierVersion: String(vendor.version),
			id: String(order.id),
		}),
	);
	const nextVersion = String((await read(order.number)).order.version);
	await as(north.member, () =>
		submit(callOffPurchase, { version: nextVersion, id: String(order.id) }),
	);
	expect((await read(number)).order.status).toBe("cancelled");
	expect(await low()).toMatchObject({ supplierId: from, unitCost: 250 });
});

test("a year's sales count the materials of orders completed in it, against their last cost", async () => {
	const [bought, unknown] = [await part("SOLD-1", 0), await part("SOLD-2", 0)];
	const number = await draft(await supplier("Margins"), bought);
	const { order, supplier: vendor } = await read(number);
	await as(north.member, () =>
		submit(orderPurchase, {
			id: String(order.id),
			version: String(order.version),
			supplierVersion: String(vendor.version),
		}),
	);
	const work = async (completed: string) => {
		const id = await value<number>(
			`insert into "order"(organization_id,number,customer_id,type,status,priority,description,labor_hours,completed_at)
			 select ?, ?, min(id), 'repair', 'completed', 'normal', 'Sold', 0, ? from customer where organization_id = ? returning id`,
			[org, `SOLD-${completed}`, Temporal.Instant.from(completed).epochMilliseconds / 1000, org],
		);
		for (const material of [bought, unknown]) {
			await rows(
				"insert into order_line(organization_id,order_id,material_id,quantity,unit_price) values(?,?,?,2,400)",
				[org, id, material],
			);
		}
	};
	await work("2019-03-01T12:00:00Z");
	await work("2019-09-01T12:00:00Z");
	await work("2019-12-31T23:00:00Z");
	expect(
		(await as(north.member, () => data(getMaterialSales, 2019), { timeZone: "UTC" }))[0].orders,
	).toBe(3);
	for (const who of [north.customer, north.engineer])
		expect((await as(who, () => call(getMaterialSales, 2019))).status).toBe(403);
	expect((await as(south.member, () => call(getMaterialSales, 2019))).status).toBe(404);
	expect(await as(shltr.owner, () => data(getMaterialSales, 2019))).toEqual([]);
	const sales = await as(north.member, () => data(getMaterialSales, 2019));
	expect(sales).toMatchObject([
		{ sku: "SOLD-1", used: 4, turnover: 1600, orders: 2, margin: 600 },
		{ sku: "SOLD-2", used: 4, turnover: 1600, orders: 2, margin: null },
	]);
});

test("half a piece doesn't come in, and neither does anything of a refused delivery", async () => {
	const [one, two] = [await part("BUY-3", 0), await part("BUY-4", 0)];
	const from = await supplier("Halves");
	await as(north.member, () =>
		submit(storePurchase, {
			...empty,
			supplierId: String(from),
			lines: [one, two].map((id) => ({ materialId: String(id), quantity: 4, unitCost: 1 })),
		}),
	);
	const number = await value<string>(
		"select number from purchase_order where supplier_id = ? order by id desc limit 1",
		[from],
	);
	const { order, lines, supplier: vendor } = await read(number);
	await as(north.member, () =>
		submit(orderPurchase, {
			version: String(order.version),
			supplierVersion: String(vendor.version),
			id: String(order.id),
		}),
	);
	const nextVersion = String((await read(order.number)).order.version);
	const refused = await as(north.member, () =>
		submit(receiveGoods, {
			id: String(order.id),
			version: nextVersion,
			locationId: "",
			lines: lines.map(({ id }, i) => ({ lineId: String(id), quantity: i ? 0.5 : 4 })),
		}),
	);
	expect(refused).toHaveProperty("issues");
	expect([await stock(one), await stock(two)]).toEqual([0, 0]);
});

test("ordering by mail needs the supplier's address", async () => {
	const number = await draft(await supplier("No Mail"), await part("BUY-5", 0));
	const { order, supplier: vendor } = await read(number);
	const refused = await as(north.member, () =>
		submit(orderPurchase, {
			version: String(order.version),
			supplierVersion: String(vendor.version),
			id: String(order.id),
			mail: true,
		}),
	);
	expect(refused).toHaveProperty("issues");
	expect((await read(number)).order.status).toBe("draft");
});

test("the order is placed when its mail doesn't go out, and whoever placed it hears that", async () => {
	const from = await supplier("Mailed", "buy@example.org");
	const material = await part("BUY-MAIL", 0);
	const place = async () => {
		const number = await draft(from, material);
		const { order, supplier: vendor } = await read(number);
		const answer = await as(north.member, () =>
			submit(orderPurchase, {
				id: String(order.id),
				version: String(order.version),
				supplierVersion: String(vendor.version),
				mail: true,
			}),
		);
		expect((await read(number)).order.status).toBe("ordered");
		return answer;
	};
	expect(await place()).toMatchObject({ status: 200, data: true });
	expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ to: "buy@example.org" }));
	// No mail server, then one that refuses it.
	send.mockResolvedValueOnce(false);
	expect(await place()).toMatchObject({ status: 200, data: false });
	send.mockRejectedValueOnce(new Error("offline"));
	expect(await place()).toMatchObject({ status: 200, data: false });
});

test("another organization neither sees nor changes it, nor buys with its records", async () => {
	const from = await supplier("North Only");
	const material = await part("BUY-6", 0);
	const number = await draft(from, material);
	const { order, supplier: vendor } = await read(number);
	expect(await as(shltr.owner, () => call(getPurchase, number))).toMatchObject({ status: 404 });
	const found = await as(shltr.owner, () => data(getPurchases, listed()));
	expect(found.rows.some((each) => each.number === number && each.id === order.id)).toBe(false);
	const choices = await as(shltr.owner, () => data(getPurchaseChoices));
	expect(choices.suppliers.some(({ id }) => id === from)).toBe(false);

	expect(
		await as(shltr.owner, () =>
			submit(orderPurchase, {
				version: String(order.version),
				supplierVersion: String(vendor.version),
				id: String(order.id),
			}),
		),
	).toMatchObject({ status: 404 });
	expect(
		await as(shltr.owner, () =>
			submit(storePurchase, {
				...empty,
				supplierId: String(from),
				lines: [{ materialId: String(material), quantity: 1, unitCost: 1 }],
			}),
		),
	).toMatchObject({ status: 404 });
	expect((await read(number)).order.status).toBe("draft");
});

test("engineers, and an organization without the module, get none of it", async () => {
	expect(await as(north.engineer, () => call(getPurchases, listed()))).not.toHaveProperty("data");
	await withoutModule("north", "purchasing", async () => {
		expect(await as(north.owner, () => call(getPurchases, listed()))).toMatchObject({
			status: 404,
		});
	});
});

test("duplicate lines and competing partial receipts never double the stock", async () => {
	const material = await part("BUY-RACE", 0);
	const number = await draft(await supplier("Race"), material);
	const { order, lines, supplier: vendor } = await read(number);
	const id = String(order.id);
	await as(north.member, () =>
		submit(orderPurchase, {
			id,
			version: String(order.version),
			supplierVersion: String(vendor.version),
		}),
	);
	const nextVersion = String((await read(order.number)).order.version);
	const line = { lineId: String(lines[0].id), quantity: 1 };
	const receive = (items = [line]) =>
		as(north.member, () =>
			submit(receiveGoods, { id, version: nextVersion, locationId: "", lines: items }),
		);
	expect(await receive([line, line])).toHaveProperty("issues");
	expect(await stock(material)).toBe(0);
	const attempts = await Promise.all([receive(), receive()]);
	expect(attempts.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 400]);
	expect(await stock(material)).toBe(1);
	expect((await read(number)).lines[0].received).toBe(1);
	expect(
		await as(north.member, () => submit(callOffPurchase, { id, version: nextVersion })),
	).toHaveProperty("issues");
});
test("draft edits, supplier changes and placing an order are checked against what was reviewed", async () => {
	const material = await part("BUY-STALE", 0);
	const supplierId = String(await supplier("First", "test@example.org"));
	const number = await draft(Number(supplierId), material);
	const { order, supplier: vendor } = await read(number);
	const id = String(order.id);
	const edit = () =>
		as(north.member, () =>
			submit(storePurchase, {
				...empty,
				id,
				supplierId,
				version: String(order.version),
				lines: [{ materialId: String(material), quantity: 3, unitCost: 1 }],
			}),
		);
	expect((await edit()).status).toBe(200);
	expect(await edit()).toHaveProperty("issues");
	expect(
		await as(north.member, () =>
			submit(orderPurchase, {
				id,
				version: String(order.version),
				supplierVersion: String(vendor.version),
			}),
		),
	).toHaveProperty("issues");
	const change = () =>
		as(north.member, () =>
			submit(storeSupplier, {
				...noDetails,
				id: supplierId,
				version: String(vendor.version),
				name: "First",
				email: "new@example.org",
			}),
		);
	expect((await change()).status).toBe(200);
	expect(await change()).toHaveProperty("issues");
	const nextVersion = String((await read(order.number)).order.version);
	expect(
		await as(north.member, () =>
			submit(orderPurchase, {
				id,
				version: nextVersion,
				supplierVersion: String(vendor.version),
				mail: true,
			}),
		),
	).toHaveProperty("issues");
	expect((await read(number)).order.status).toBe("draft");
});
test("only usable quantities are ordered and the list rounds half cents like the detail", async () => {
	const id = await part("BUY-CENTS", 0);
	const from = await supplier("Rounding");
	const save = (quantity: number, unitCost = 0.5) =>
		as(north.member, () =>
			submit(storePurchase, {
				...empty,
				supplierId: String(from),
				lines: [{ materialId: String(id), quantity, unitCost }],
			}),
		);
	expect(await save(0.5)).toHaveProperty("issues");
	await rows("update material set unit='m' where id=?", [id]);
	expect(await save(0.001)).toHaveProperty("issues");
	expect(await save(0.29, 1.005)).toHaveProperty("issues");
	expect((await save(0.29)).status).toBe(200);
	const [first] = (await as(north.member, () => data(getPurchases, listed()))).rows;
	expect(first.total).toBe(15);
	const { order, lines, supplier: vendor } = await read(first.number);
	expect(lineAmount(lines[0].quantity, lines[0].unitCost)).toBe(first.total);
	const key = String(order.id);
	await as(north.member, () =>
		submit(orderPurchase, {
			id: key,
			version: String(order.version),
			supplierVersion: String(vendor.version),
		}),
	);
	const nextVersion = String((await read(order.number)).order.version);
	expect(
		await as(north.member, () =>
			submit(receiveGoods, {
				id: key,
				version: nextVersion,
				locationId: "",
				lines: [{ lineId: String(lines[0].id), quantity: 0.005 }],
			}),
		),
	).toHaveProperty("issues");
	expect(await stock(id)).toBe(0);
});

test("the list searches, filters, totals and pages every order in the database", async () => {
	const [from, material] = [await supplier("Many Orders"), await part("BUY-MANY", 0)];
	await rows(
		`with recursive n(i) as (select 1 union all select i + 1 from n where i < 230)
		insert into purchase_order(organization_id,number,supplier_id,status,reference)
		select ?, 'MANY-' || printf('%03d', i), ?, case when i > 225 then 'received' else 'ordered' end, 'Bulk' from n`,
		[org, from],
	);
	await rows(
		`insert into purchase_line(organization_id,purchase_order_id,material_id,quantity,unit_cost)
		select ?, id, ?, 0.29, 50 * cast(substr(number, 6) as integer) from purchase_order where supplier_id = ?`,
		[org, material, from],
	);
	const list = (search: string) =>
		as(north.member, () => data(getPurchases, listed(`supplier=${from}&${search}`)));

	// The open ones unless asked otherwise, more than the 200 the page used to stop at.
	const open = await list("");
	expect(open.rowCount).toBe(225);
	expect(open.rows[0]).toMatchObject({
		number: "MANY-225",
		supplier: { id: from, name: "Many Orders" },
		total: lineAmount(0.29, 50 * 225),
	});
	const last = await as(north.member, () =>
		data(getPurchases, {
			...open.query,
			pageIndex: Math.floor((open.rowCount - 1) / open.query.pageSize),
		}),
	);
	expect(last.rows.at(-1)!.number).toBe("MANY-001");
	expect((await list("status=")).rowCount).toBe(230);
	expect((await list("status=received&sort=total")).rows.map((row) => row.number)).toEqual([
		"MANY-226",
		"MANY-227",
		"MANY-228",
		"MANY-229",
		"MANY-230",
	]);
	// 0.29 × € 0.50 is 15 cents: the filter counts as the column does.
	expect((await list("total=0.15..0.15")).rows.map((row) => row.number)).toEqual(["MANY-001"]);
	expect((await list("expected=none&q=bulk 017")).rows.map((row) => row.number)).toEqual([
		"MANY-017",
	]);

	const facets = await as(north.member, () =>
		data(getPurchaseFacets, whereOf(listed(`supplier=${from}`))),
	);
	expect(facets.status).toEqual({ ordered: 225, received: 5 });
	const options = (who: typeof north.member) =>
		as(who, () =>
			data(getPurchaseSupplierOptions, {
				where: whereOf(listed()),
				search: "many",
				selected: [String(from)],
			}),
		);
	expect((await options(north.member)).options).toMatchObject([
		{ value: String(from), label: "Many Orders", count: 225 },
	]);
	// Another tenant's supplier is no option, nor a way to its orders.
	expect(await options(shltr.owner)).toMatchObject({ options: [], selected: [] });
	const foreign = await as(shltr.owner, () => data(getPurchases, listed(`supplier=${from}`)));
	expect(foreign.rowCount).toBe(0);
});

test("51 outstanding lines can be received in either batch with fresh versions and matching stock", async () => {
	const number = await draft(await supplier("Bulk"), await part("BULK-0", 0), 1);
	const { order } = await read(number);
	await rows("update purchase_order set status='ordered' where id=?", [order.id]);
	for (let i = 1; i <= 50; i++) {
		const material = await part("BULK-" + i, 0);
		await rows(
			"insert into purchase_line(organization_id,purchase_order_id,material_id,quantity,unit_cost) values(?,?,?,1,100)",
			[org, order.id, material],
		);
	}
	for (const size of [1, 50]) {
		const current = await read(number);
		const batch = receiptBatches(current.lines).at(-1)!;
		expect(batch).toHaveLength(size);
		expect(
			await as(north.member, () =>
				submit(receiveGoods, {
					id: String(order.id),
					version: String(current.order.version),
					lines: batch.map((line) => ({ lineId: String(line.id), quantity: 1 })),
				}),
			),
		).toMatchObject({ status: 200 });
	}
	expect((await read(number)).order.status).toBe("received");
	expect(
		await value(
			"select count(*) from material where organization_id=? and sku like 'BULK-%' and stock=1",
			[org],
		),
	).toBe(51);
	expect(
		await value(
			"select sum(quantity) from stock_movement where organization_id=? and kind='receipt' and note=?",
			[org, number],
		),
	).toBe(51);
});
