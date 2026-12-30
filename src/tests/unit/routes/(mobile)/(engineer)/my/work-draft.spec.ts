import * as env from "$app/env/private";
import { WORK_DRAFT_TENANTS, WORK_REPORT_PILOT_SLUGS } from "$app/env/private";
import { getRequestEvent } from "$app/server";
import { afterEach, beforeAll, expect, test, vi } from "vite-plus/test";

import { currentDay, startOfDay } from "#lib/dates.ts";
import {
	workDraftTextLimit,
	type WorkDraftProvider,
} from "#lib/orders/server/work-draft/extract.ts";
import { workDraftProviders } from "#lib/orders/server/work-draft/propose.ts";
import { noteOwner } from "#lib/server/auth/index.ts";
import { getMyOrder } from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import {
	prepareServiceReport,
	recordReportTrial,
	proposeWorkPerformed,
} from "#routes/(mobile)/(engineer)/my/work-draft.remote.ts";
import {
	dutchExplanation,
	fakeWorkDraftProvider,
} from "#unit/lib/orders/server/work-draft/fake.test-support.ts";
import { contactOf, engineerIdOf } from "#unit/lib/server/access/support.ts";
import {
	as,
	call,
	north,
	organizationId,
	rows,
	signedOut,
	south,
	value,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";
import { tenantDump } from "#unit/lib/server/undo/round-trip.test-support.ts";
import { freezeNow } from "#unit/temporal-support.ts";

const org = organizationId("north");
const actor = north.engineer;
const colleague = { ...actor, email: "other.shift@north.harness.example" };
const plain = { kind: "plain", text: dutchExplanation };
let id: number, customerId: number, unit: number, roller: number, southern: number;

beforeAll(async () => {
	const contact = await contactOf(north.customer);
	customerId = contact.customerId;
	await rows("update portal_contact set all_sites=0 where id=?", [contact.id]);
	const day = await as(actor, () => startOfDay(currentDay()).epochMilliseconds / 1000);
	id = await value<number>(
		`insert into "order"(organization_id,customer_id,number,description,planning_remarks,type,priority,status,engineer_id,scheduled_for,scheduled_until)
		 values (?,?,'SYNTH-17','Repair','PRIVATE','repair','normal','in_progress',?,?,?) returning id`,
		[org, customerId, await engineerIdOf(actor), day, day + 150000],
	);
	await rows("insert into order_note(organization_id,order_id,text) values (?,?,'INTERNAL')", [
		org,
		id,
	]);
	unit = await value<number>("select id from equipment where customer_id=? limit 1", [customerId]);
	await rows("update equipment set name='D-17' where id=?", [unit]);
	await rows(
		"insert into order_unit(organization_id,order_id,customer_id,equipment_id,position) values(?,?,?,?,0)",
		[org, id, customerId, unit],
	);
	const part = (tenant: string) =>
		value<number>(
			"insert into material(organization_id,sku,name,unit,unit_price,stock) values(?,'R-17','Looprol','pcs',500,23) returning id",
			[tenant],
		);
	roller = await part(org);
	southern = await part(organizationId("south"));
});

afterEach(() => {
	workDraftProviders.clear();
	WORK_DRAFT_TENANTS.length = 0;
	WORK_REPORT_PILOT_SLUGS.length = 0;
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

let now = Date.now();
function enable(provider: WorkDraftProvider = fakeWorkDraftProvider) {
	const recorded = vi.fn(provider);
	vi.spyOn(Date, "now").mockReturnValue((now += 60_000));
	WORK_DRAFT_TENANTS.push(org);
	workDraftProviders.set(org, recorded);
	return recorded;
}
const offer = (who = actor) =>
	as(who, async () => (await call(getMyOrder, "SYNTH-17")).data?.reportTools);
const report = (who = actor, overrides: Record<string, unknown> = {}) =>
	as(who, () => call(prepareServiceReport, { id, customerId, owner: noteOwner(), ...overrides }));
const propose = (who = actor, overrides: Record<string, unknown> = {}) =>
	as(
		who,
		() =>
			call(proposeWorkPerformed, {
				id,
				customerId,
				owner: noteOwner(),
				text: dutchExplanation,
				...overrides,
			}),
		{ locale: "nl" },
	);

test("only this customer, account and assigned engineer on a working day can request a proposal", async () => {
	const provider = enable();
	expect(
		await signedOut(() => call(proposeWorkPerformed, { id, customerId, owner: "", text: "work" })),
	).toMatchObject({ status: 401 });
	for (const role of [north.customer, north.member]) {
		expect(await propose(role)).toMatchObject({ status: 403 });
		expect(await report(role)).toMatchObject({ status: 403 });
	}
	for (const person of [south.engineer, colleague]) {
		expect(await propose(person)).toMatchObject({ status: 404 });
		expect(await report(person)).toMatchObject({ status: 404 });
	}
	for (const invalid of [{ owner: "other" }, { customerId: customerId + 1 }, { text: "PRIVATE" }])
		expect(await report(actor, invalid)).toMatchObject({ status: 400 });
	for (const invalid of [
		{ owner: "other" },
		{ customerId: customerId + 1 },
		{ parts: [southern] },
		{ text: " " },
		{ text: " ".repeat(workDraftTextLimit) + "x" },
	]) {
		expect(await propose(actor, invalid)).toMatchObject({ status: 400 });
	}
	const other = await engineerIdOf(colleague);
	await rows("insert into order_colleague(organization_id,order_id,engineer_id) values(?,?,?)", [
		org,
		id,
		other,
	]);
	await rows(
		"insert into order_worker_days(organization_id,order_id,engineer_id,from_day,until_day) values(?,?,?,1,1)",
		[org, id, other],
	);
	expect(await propose(colleague)).toMatchObject({ status: 404 });
	expect(await offer(colleague)).toBeUndefined();
	expect(await report(colleague)).toMatchObject({ status: 404 });
	expect(provider).not.toHaveBeenCalled();
	await rows("update order_worker_days set from_day=0 where order_id=?", [id]);
	expect(await offer(colleague)).toMatchObject({ limit: workDraftTextLimit });
	expect(await propose(colleague)).toMatchObject({ status: 200, data: { kind: "draft" } });
	await rows("delete from order_worker_days where order_id=? and engineer_id=?", [id, other]);
	await rows("delete from order_colleague where order_id=? and engineer_id=?", [id, other]);
});

test("only completed inspections, customer advice and unpriced quantities can enter an outline", async () => {
	const provider = enable();
	const serial = await value<string>("select serial_number from equipment where id=?", [unit]);
	const checklist = await value<number>(
		`insert into checklist(organization_id,order_id,equipment_id,template_id,name,validity_months,kind,remarks)
		 select organization_id,?,?,id,'Gate',12,'inspection','Replace seal next visit.' from checklist_template where organization_id=? limit 1 returning id`,
		[id, unit, org],
	);
	const line = await value<number>(
		"insert into order_line(organization_id,order_id,material_id,quantity,unit_price) values(?,?,?,2,918273) returning id",
		[org, id, roller],
	);
	try {
		await rows(
			"insert into checklist_result(organization_id,checklist_id,text,position,result,remark) values(?,?,'Lower seal',0,'nok','Not repaired.')",
			[org, checklist],
		);
		const materials = ["Looprol · 2 pcs"];
		expect((await report()).data).toEqual({
			problem: "Repair",
			materials,
			findings: [],
			incomplete: [serial],
			advice: [],
		});
		await rows("update checklist set status='completed' where id=?", [checklist]);
		await rows("update checklist_result set result=null where checklist_id=?", [checklist]);
		expect((await report()).data).toMatchObject({ incomplete: [serial], findings: [], advice: [] });
		await rows("update checklist_result set result='nok' where checklist_id=?", [checklist]);
		const snapshot = await tenantDump(org);
		const response = await report();
		expect(response.data).toEqual({
			problem: "Repair",
			materials,
			findings: [{ text: serial + " · 1 rejected · Lower seal · Not repaired.", rejected: true }],
			incomplete: [],
			advice: [serial + " · Replace seal next visit."],
		});
		expect(await tenantDump(org)).toEqual(snapshot);
		await withoutModule("north", "materials", async () => {
			expect((await report()).data?.materials).toEqual([]);
		});
		await withoutModule("north", "checklists", async () => {
			expect((await report()).data).toEqual({
				problem: "Repair",
				materials,
				findings: [],
				incomplete: [],
				advice: [],
			});
		});
		expect(provider).not.toHaveBeenCalled();
	} finally {
		await rows("delete from checklist where id=?", [checklist]);
		await rows("delete from order_line where id=?", [line]);
	}
});

test("a tenant and a provider must both opt in", async () => {
	const provider = vi.fn(fakeWorkDraftProvider);
	workDraftProviders.set(org, provider);
	expect((await offer())?.limit).toBeUndefined();
	expect(await propose()).toMatchObject({ data: plain });
	WORK_DRAFT_TENANTS.push(organizationId("south"));
	expect(await propose()).toMatchObject({ data: plain });
	WORK_DRAFT_TENANTS.push(org);
	expect(await offer()).toMatchObject({ limit: workDraftTextLimit });
	workDraftProviders.delete(org);
	expect((await offer())?.limit).toBeUndefined();
	expect(await propose()).toMatchObject({ data: plain });
	expect(provider).not.toHaveBeenCalled();
});

test("recording a start or crossing midnight keeps the same engineer’s open editor", async () => {
	enable();
	const midnight = await as(actor, () => startOfDay(currentDay().add({ days: 1 })));
	freezeNow(midnight.subtract({ minutes: 1 }));
	const before = await offer();
	expect(before).toMatchObject({ engineerId: await engineerIdOf(actor) });
	const activity = await value<number>(
		`insert into activity(organization_id,user_id,user_name,action,subject_type,subject_id,subject_label,created_at)
		select organization_id,user_id,'Test','work_started','order',?,'Test',? from engineer where id=? returning id`,
		[String(id), Temporal.Now.instant().epochMilliseconds / 1000, await engineerIdOf(actor)],
	);
	try {
		expect(await offer()).toEqual(before);
		freezeNow(midnight);
		expect(await offer()).toEqual(before);
	} finally {
		await rows("delete from activity where id=?", [activity]);
	}
});

test("each POST sends only bounded, permitted choices and leaves the entire order, activity and stock untouched", async () => {
	const provider = enable(async (input, signal) => {
		const { request } = getRequestEvent();
		expect(request.method).toBe("POST");
		expect(request.url).not.toContain("?");
		return fakeWorkDraftProvider(input, signal);
	});
	const snapshot = async () => ({
		tenant: await tenantDump(org),
		activity: await rows("select * from activity order by id"),
	});
	const before = await snapshot();
	for (let i = 0; i < 2; i++) {
		expect(await propose()).toMatchObject({
			status: 200,
			refreshed: [],
			data: {
				kind: "draft",
				work: [{ unitId: String(unit), text: "Twee looprollen vervangen en rails gesmeerd." }],
				parts: [{ action: "used", quantity: 2, candidateIds: [String(roller)] }],
			},
		});
	}
	expect(provider).toHaveBeenCalledTimes(2);
	const [sent] = provider.mock.calls[0];
	expect(sent).toEqual({
		text: dutchExplanation,
		language: "nl",
		units: [{ id: String(unit), label: expect.stringContaining("D-17") }],
		parts: expect.arrayContaining([
			{ id: String(roller), label: "Looprol (R-17)", unit: "pcs", whole: true },
		]),
	});
	expect(sent.parts.some((item) => item.id === String(southern))).toBe(false);
	expect(await snapshot()).toEqual(before);
});

test("the report and proposed follow-up are independent of each optional editor", async () => {
	enable();
	for (const name of ["checklists", "materials", "workforce"] as const) {
		await withoutModule("north", name, async () => {
			expect(await propose()).toMatchObject({
				data: {
					kind: "draft",
					work: [{ text: "Twee looprollen vervangen en rails gesmeerd." }],
					followUp: [
						{ unitId: String(unit), text: "Volgende keer de onderste afdichting vervangen." },
					],
				},
			});
		});
	}
});

test("no catalogue when Materials is off and only wording without modules", async () => {
	const provider = enable();
	await withoutModule("north", "materials", async () => {
		expect(await propose()).toMatchObject({ data: { kind: "draft", parts: [] } });
		expect(provider.mock.calls[0][0].parts).toEqual([]);
	});
	const modules = await rows<{ module_id: string }>(
		"delete from organization_module where organization_id=? returning module_id",
		[org],
	);
	try {
		expect((await report()).data).toEqual({
			problem: "Repair",
			materials: [],
			findings: [],
			incomplete: [],
			advice: [],
		});
		const { data } = await propose();
		expect(data).toMatchObject({
			kind: "draft",
			work: [{ unitId: null }],
			followUp: [{ unitId: null }],
			findings: [],
			parts: [],
			times: [],
		});
		expect(provider.mock.calls[1][0]).toMatchObject({ parts: [], units: [] });
	} finally {
		for (const row of modules)
			await rows("insert into organization_module(organization_id,module_id) values(?,?)", [
				org,
				row.module_id,
			]);
	}
});

test("the absence of matches is not the absence of modules", async () => {
	const provider = enable();
	await rows("delete from order_unit where order_id=?", [id]);
	try {
		const answer = await withoutModule("north", "materials", () => propose());
		expect(provider.mock.calls[0][0]).toMatchObject({ units: [], parts: [] });
		expect(answer.data).toMatchObject({
			kind: "draft",
			findings: [{ unitId: null }],
			times: [expect.any(String)],
		});
	} finally {
		await rows(
			"insert into order_unit(organization_id,order_id,customer_id,equipment_id,position) values(?,?,?,?,0)",
			[org, id, customerId, unit],
		);
	}
});

async function addSecondDoor() {
	const second = await value<number>(
		`insert into equipment(organization_id,customer_id,site_id,category_id,name,serial_number,model,manufacturer,status,installed_at,warranty_until,qr_token)
		 select organization_id,customer_id,site_id,category_id,name,'SYN-2',model,manufacturer,status,installed_at,warranty_until,'SYN-2' from equipment where id=? returning id`,
		[unit],
	);
	await rows(
		"insert into order_unit(organization_id,order_id,customer_id,equipment_id,position) values(?,?,?,?,1)",
		[org, id, customerId, second],
	);
	return second;
}

test("the editable report names each matched door without exposing the catalogue serials", async () => {
	const second = await addSecondDoor();
	try {
		await rows("update equipment set name='D-18' where id=?", [second]);
		const firstWork = "Beide fotocellen schoongemaakt.";
		const secondWork = "Twee nieuwe fotocellen gemonteerd.";
		const work = [
			{ unitId: String(unit), text: firstWork, evidence: firstWork },
			{ unitId: String(second), text: secondWork, evidence: secondWork },
		];
		enable(async () => JSON.stringify({ work, findings: [], followUp: [], parts: [], times: [] }));
		const text = `D-17. ${firstWork} D-18. ${secondWork}`;
		expect(await propose(actor, { text })).toMatchObject({
			data: { kind: "draft", work, report: `D-17: ${firstWork}\nD-18: ${secondWork}` },
		});
	} finally {
		await rows("delete from order_unit where equipment_id=?", [second]);
		await rows("delete from equipment where id=?", [second]);
	}
});

test("differentiates identical titles and still finds a late SKU beside a broad term", async () => {
	const provider = enable();
	const second = await addSecondDoor();
	try {
		expect(await propose()).toMatchObject({ data: { kind: "draft", work: [{ unitId: null }] } });
		const units = provider.mock.calls[0][0].units;
		expect(units[0].label).not.toBe(units[1].label);
		await rows(
			`with recursive parts(n) as (values(1) union all select n+1 from parts where n < 20)
			insert into material(organization_id,sku,name,unit,unit_price,stock) select ?, 'SYN-'||n,'Broadword','pcs',500,23 from parts`,
			[org],
		);
		await propose(actor, { text: "Broadword" });
		expect(provider.mock.calls[1][0].parts).toHaveLength(20);
		await rows(
			"insert into material(organization_id,sku,name,unit,unit_price,stock) values(?,'X2','Broadword','pcs',500,23)",
			[org],
		);
		const words = Array.from({ length: 110 }, (_, i) => `test${i}`).join(" ");
		await propose(actor, { text: `${words} broadword r-17 x2` });
		expect(provider.mock.calls[2][0].parts.map((item) => item.label)).toEqual([
			"Looprol (R-17)",
			"Broadword (X2)",
		]);
	} finally {
		// "worden" also matches Broadword. Keep this oversized list local to its test.
		await rows("delete from material where organization_id=? and name='Broadword'", [org]);
		await rows("delete from order_unit where equipment_id=?", [second]);
		await rows("delete from equipment where id=?", [second]);
	}
});

test("a failed lookup returns only the original explanation", async () => {
	const provider = enable();
	await rows("alter table material rename to unavailable_material");
	try {
		expect(await propose()).toMatchObject({ status: 200, data: plain });
		expect(provider).not.toHaveBeenCalled();
	} finally {
		await rows("alter table unavailable_material rename to material");
	}
});

test("a provider cannot offer South's part or leak its failure", async () => {
	const provider = enable(async (input, signal) => {
		const json = JSON.parse(await fakeWorkDraftProvider(input, signal));
		json.parts[0].candidateIds = [String(southern)];
		return JSON.stringify(json);
	});
	expect(await propose()).toMatchObject({ data: plain });
	provider.mockRejectedValueOnce(new Error(dutchExplanation));
	expect(await propose()).toMatchObject({ data: plain });
});

test("limiting parallel requests and disabling the tenant leave only the original text", async () => {
	const wait = Promise.withResolvers<void>();
	const started = Promise.withResolvers<void>();
	let count = 0;
	enable(async (input, signal) => {
		if (++count === 2) started.resolve();
		await wait.promise;
		return fakeWorkDraftProvider(input, signal);
	});
	const pair = Promise.all([propose(), propose()]);
	await started.promise;
	expect(await propose()).toMatchObject({ data: plain });
	expect(count).toBe(2);
	workDraftProviders.delete(org);
	wait.resolve();
	expect(await pair).toMatchObject([{ data: plain }, { data: plain }]);
});

test("ten calls in a rolling minute, including failures, then plain text until capacity returns", async () => {
	const provider = enable(async () => "bad reply");
	for (let i = 0; i < 11; i++) expect(await propose()).toMatchObject({ data: plain });
	expect(provider).toHaveBeenCalledTimes(10);
	vi.mocked(Date.now).mockReturnValue(now + 60000);
	await propose(actor, { text: "x".repeat(workDraftTextLimit) });
	expect(provider).toHaveBeenCalledTimes(11);
});

test("completion before or during a request rules out proposals", async () => {
	const provider = enable(async (input, signal) => {
		await rows(`update "order" set status='completed' where id=?`, [id]);
		return fakeWorkDraftProvider(input, signal);
	});
	try {
		expect(await propose()).toMatchObject({ status: 400 });
		expect(await propose()).toMatchObject({ status: 400 });
		expect(provider).toHaveBeenCalledOnce();
		expect(await report()).toMatchObject({ status: 400 });
	} finally {
		await rows(`update "order" set status='in_progress' where id=?`, [id]);
	}
});

test("an order taken off the engineer while waiting is no longer readable", async () => {
	enable(async (input, signal) => {
		await rows('update "order" set engineer_id=null where id=?', [id]);
		return fakeWorkDraftProvider(input, signal);
	});
	try {
		expect(await propose()).toMatchObject({ status: 404 });
	} finally {
		await rows('update "order" set engineer_id=? where id=?', [await engineerIdOf(actor), id]);
	}
});

async function listPilot() {
	WORK_REPORT_PILOT_SLUGS.push(
		await value<string>("select slug from organization where id=?", [org]),
	);
	vi.spyOn(Date, "now").mockReturnValue((now += 60_000));
}
const simpleReport = "Motor getest.";
const empty = { work: [], findings: [], followUp: [], times: [], parts: [] };
function pilotProvider(
	reply: object = {
		...empty,
		work: [{ text: simpleReport, evidence: simpleReport, unitId: null }],
	},
) {
	vi.spyOn(env, "WORK_REPORT_PILOT_API_KEY", "get").mockReturnValue("synthetic-key");
	const send = vi.fn(async (_url: string, _options: RequestInit & { body: string }) =>
		Response.json({
			content: [{ type: "text", text: JSON.stringify(reply) }],
			stop_reason: "end_turn",
			usage: { input_tokens: 250, output_tokens: 38 },
		}),
	);
	vi.stubGlobal("fetch", send);
	return send;
}

test("pilot needs both a tenant slug and key, an active assignment and the full client", async () => {
	const pilot = { pilot: "full", text: simpleReport };
	await listPilot();
	expect((await offer())?.limit).toBeUndefined();
	WORK_REPORT_PILOT_SLUGS.length = 0;
	const send = pilotProvider();
	WORK_REPORT_PILOT_SLUGS.push("not-this-tenant");
	expect((await offer())?.limit).toBeUndefined();
	expect((await propose(actor, pilot)).data).toEqual({ kind: "plain", text: simpleReport });
	await listPilot();
	expect(await offer()).toMatchObject({ pilot: "full", limit: workDraftTextLimit });
	expect((await propose()).data).toEqual(plain);
	expect((await propose(actor, { pilot: true })).data).toEqual(plain);
	for (const who of [south.engineer, colleague])
		expect((await propose(who, pilot)).status).toBe(404);
	expect((await propose(actor, { ...pilot, owner: "other" })).status).toBe(400);
	expect((await propose(actor, { ...pilot, parts: [] })).status).toBe(400);
	expect((await propose(actor, { ...pilot, text: "Privé: geheim." })).data).toMatchObject({
		kind: "plain",
	});
	expect(send).not.toHaveBeenCalled();
	const answer = await propose(actor, { ...pilot, text: simpleReport + " Privé: looprol." });
	expect(answer.data).toMatchObject({
		kind: "draft",
		report: simpleReport,
		parts: [],
		times: [],
		followUp: [],
		findings: [],
	});
	expect(send).toHaveBeenCalledTimes(1);
	const request = JSON.parse(send.mock.calls[0][1].body);
	expect(JSON.parse(request.messages[0].content)).toEqual({
		language: "nl",
		text: simpleReport,
		units: [{ id: "u0", label: expect.stringContaining("D-17") }],
		parts: [{ id: "p0", label: "Motorblok circulatiepomp (MAT-0008)", unit: "pcs", whole: true }],
	});
	expect(request.model).toBe("claude-haiku-5-5");
	expect(
		await rows(
			"select offered,withheld,requests,metered from work_draft_pilot_usage where organization_id=?",
			[org],
		),
	).toEqual([{ offered: 1, withheld: 1, requests: 1, metered: 1 }]);
});

test("the full pilot suggests all sections from scoped choices and writes only usage counts", async () => {
	await listPilot();
	const serial = await value<string>("select serial_number from equipment where id=?", [unit]);
	const payload = {
		text: dutchExplanation,
		language: "nl" as const,
		units: [{ id: "u0", label: serial + " · D-17" }],
		parts: [
			{ id: "p0", label: "Mechanische asafdichting (MAT-0009)", unit: "pcs", whole: true },
			{ id: "p1", label: "Looprol (R-17)", unit: "pcs", whole: true },
		],
	};
	const reply = await fakeWorkDraftProvider(payload, new AbortController().signal);
	const send = pilotProvider(JSON.parse(reply));
	const snapshot = async () => ({
		tenant: await tenantDump(org, { except: ["work_draft_pilot_usage"] }),
		activity: await rows("select * from activity order by id"),
	});
	const before = await snapshot();
	const result = await propose(actor, {
		pilot: "full",
		text: dutchExplanation + " Privé: bel Violet.",
	});
	expect(send).toHaveBeenCalledOnce();
	const request = JSON.parse(send.mock.calls[0][1].body);
	expect(JSON.parse(request.messages[0].content)).toEqual({
		...payload,
		text: dutchExplanation.replaceAll(". ", ".\n"),
	});
	expect(result).toMatchObject({
		status: 200,
		refreshed: [],
		data: {
			kind: "draft",
			report: "Twee looprollen vervangen en rails gesmeerd.",
			work: [{ unitId: String(unit) }],
			findings: [{ unitId: String(unit), text: "De onderste afdichting is versleten" }],
			followUp: [{ unitId: String(unit), text: "Volgende keer de onderste afdichting vervangen." }],
			parts: [{ action: "used", quantity: 2, candidateIds: [String(roller)] }],
			times: ["Ik was er ongeveer een kwartier langer mee bezig dan gepland."],
		},
	});
	expect(await snapshot()).toEqual(before);
});

test("a pilot may offer only a follow-up, but must reject unknown equipment", async () => {
	await listPilot();
	const text = "Morgen de klant bellen.";
	const followUp = [{ text, evidence: text, unitId: "u0" }];
	pilotProvider({ ...empty, followUp });
	const input = { text, pilot: "full" };
	expect((await propose(actor, input)).data).toMatchObject({
		kind: "draft",
		report: "",
		followUp: [{ text, unitId: String(unit) }],
	});
	followUp[0].unitId = "u1";
	expect((await propose(actor, input)).data).toEqual({ kind: "plain", text });
});

test("disabling a pilot during generation drops the result and never selects a demo provider", async () => {
	const demo = enable();
	await listPilot();
	const send = pilotProvider();
	const original = send.getMockImplementation()!;
	send.mockImplementationOnce(async (...args) => {
		WORK_REPORT_PILOT_SLUGS.length = 0;
		return original(...args);
	});
	const input = { text: simpleReport, pilot: "full" };
	expect((await propose(actor, input)).data).toEqual({ kind: "plain", text: simpleReport });
	expect((await propose(actor, input)).data).toMatchObject({ kind: "plain" });
	expect(send).toHaveBeenCalledTimes(1);
	expect(demo).not.toHaveBeenCalled();
});

test("pilot samples accept only a checked visit and bounded content-free counts", async () => {
	await listPilot();
	pilotProvider();
	const sample = (who = actor, override: Record<string, unknown> = {}) =>
		as(who, () =>
			call(recordReportTrial, {
				id,
				customerId,
				owner: noteOwner(),
				event: "saved",
				mode: "edited",
				seconds: 13,
				...override,
			}),
		);
	expect((await sample(south.engineer)).status).toBe(404);
	expect((await sample(north.member)).status).toBe(403);
	for (const bad of [
		{ owner: "other" },
		{ text: "PRIVATE" },
		{ seconds: 3601 },
		{ seconds: -1 },
		{ seconds: 1.5 },
		{ mode: "foo" },
	])
		expect((await sample(actor, bad)).status).toBe(400);
	await sample();
	WORK_REPORT_PILOT_SLUGS.length = 0;
	await sample();
	expect(await rows("select * from work_draft_pilot_event where organization_id=?", [org])).toEqual(
		[{ organization_id: org, event: "saved", mode: "edited", seconds: 13, total: 1 }],
	);
});

test.each([
	["status='completed'", 400],
	["engineer_id=null", 404],
] as const)("pilot rechecks the visit after %s", async (change, status) => {
	await listPilot();
	const send = pilotProvider();
	const original = send.getMockImplementation()!;
	send.mockImplementationOnce(async (...args) => {
		await rows(`update "order" set ${change} where id=?`, [id]);
		return original(...args);
	});
	try {
		expect(await propose(actor, { text: simpleReport, pilot: "full" })).toMatchObject({ status });
		expect(send).toHaveBeenCalledOnce();
	} finally {
		await rows(`update "order" set status='in_progress', engineer_id=? where id=?`, [
			await engineerIdOf(actor),
			id,
		]);
	}
});

test("pilot frees a parallel slot after a failed request", async () => {
	await listPilot();
	const send = pilotProvider();
	const ready = Promise.withResolvers<void>();
	const release = Promise.withResolvers<void>();
	const fail = async () => {
		if (send.mock.calls.length === 2) ready.resolve();
		await release.promise;
		return new Response(null, { status: 503 });
	};
	send.mockImplementationOnce(fail).mockImplementationOnce(fail);
	const request = () => propose(actor, { text: simpleReport, pilot: "full" });
	const pair = Promise.all([request(), request()]);
	await ready.promise;
	try {
		expect((await request()).data).toEqual({ kind: "plain", text: simpleReport });
		expect(send).toHaveBeenCalledTimes(2);
	} finally {
		release.resolve();
	}
	await pair;
	expect((await request()).data).toMatchObject({ kind: "draft", report: simpleReport });
});
