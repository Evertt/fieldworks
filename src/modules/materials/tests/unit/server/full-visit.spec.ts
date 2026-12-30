import * as env from "$app/env/private";
import { WORK_DRAFT_TENANTS, WORK_REPORT_PILOT_SLUGS } from "$app/env/private";
import { afterEach, beforeAll, expect, test, vi } from "vite-plus/test";

import { currentDay, startOfDay } from "#lib/dates.ts";
import { formatMinutes } from "#lib/i18n/index.ts";
import { getWorkCheck } from "#lib/orders/detail/work-check.remote.ts";
import { getOrder, saveOrderTime } from "#lib/orders/remotes.ts";
import { serveWorkOrder } from "#lib/orders/server/index.ts";
import { workDraftProviders } from "#lib/orders/server/propose-work-draft.ts";
import { VisitSuggestions } from "#lib/shells/engineer/visit-suggestions.svelte.ts";
import { saveFieldMaterials } from "#modules/materials/engineer/materials.remote.ts";
import { lineSnapshot } from "#modules/materials/line-snapshot.ts";
import { getPortalOrder } from "#routes/(mobile)/(customer)/portal/customer.remote.ts";
import {
	completeWork,
	getMyOrder,
	saveWorkPerformed,
	setOut,
	startWork,
} from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import { followUp } from "#routes/(mobile)/(engineer)/my/follow-up.remote.ts";
import { proposeWorkPerformed } from "#routes/(mobile)/(engineer)/my/work-draft.remote.ts";
import {
	dutchExplanation,
	fakeWorkDraftProvider,
} from "#unit/lib/orders/server/fake-work-draft.test-support.ts";
import { contactOf, engineerIdOf } from "#unit/lib/server/access/support.ts";
import {
	as,
	data,
	north,
	organizationId,
	rows,
	submit,
	value,
} from "#unit/lib/server/harness/index.ts";
import { pdfTexts } from "#unit/pdf.test-support.ts";
import { drawn } from "#unit/signature.test-support.ts";
import { freezeNow } from "#unit/temporal-support.ts";

const org = organizationId("north");
const actor = north.engineer;
let customerId: number, unit: number, roller: number, seal: number;

beforeAll(async () => {
	const contact = await contactOf(north.customer);
	customerId = contact.customerId;
	await rows("update portal_contact set all_sites=1 where id=?", [contact.id]);
	unit = await value<number>("select id from equipment where customer_id=? limit 1", [customerId]);
	await rows("update equipment set name='D-17' where id=?", [unit]);
	const stockItem = (name: string, sku: string) =>
		value<number>(
			"insert into material(organization_id,sku,name,unit,unit_price,stock) values(?,?,?,'pcs',500,23) returning id",
			[org, sku, name],
		);
	roller = await stockItem("Looprol", "R-17");
	seal = await stockItem("Onderste afdichting", "S-17");
});

afterEach(() => {
	workDraftProviders.clear();
	WORK_DRAFT_TENANTS.length = 0;
	WORK_REPORT_PILOT_SLUGS.length = 0;
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

async function visit(number: string) {
	const day = await as(actor, () => startOfDay(currentDay()));
	const id = await value<number>(
		`insert into "order"(organization_id,customer_id,number,description,planning_remarks,type,priority,status,engineer_id,scheduled_for)
		values (?,?,?,'Repair D-17','PRIVATE','repair','normal','scheduled',?,?) returning id`,
		[
			org,
			customerId,
			number,
			await engineerIdOf(actor),
			day.add({ hours: 8 }).epochMilliseconds / 1000,
		],
	);
	await rows(
		"insert into order_unit(organization_id,order_id,customer_id,equipment_id,position) values(?,?,?,?,0)",
		[org, id, customerId, unit],
	);
	const checklist = await value<number>(
		`insert into checklist(organization_id,order_id,equipment_id,template_id,name,validity_months,kind)
		 select organization_id,?,?,id,'Gate',12,'inspection' from checklist_template where organization_id=? limit 1 returning id`,
		[id, unit, org],
	);
	const point = await value<number>(
		"insert into checklist_result(organization_id,checklist_id,text,position) values(?,?,'Lower seal',0) returning id",
		[org, checklist],
	);
	return { id, day, checklist, point };
}

const manual = {
	work: "Twee looprollen vervangen en rails gesmeerd.",
	finding: "De onderste afdichting is versleten",
	description: "Volgende keer de onderste afdichting vervangen.",
};

async function choices(number: string, assisted: boolean, pilot: boolean) {
	const { order, noteOwner, reportTools, workRevision } = await data(getMyOrder, number);
	const typed = { ...manual, materialId: String(roller), quantity: 2, unitId: String(unit) };
	const attempt = () =>
		data(proposeWorkPerformed, {
			id: order.id,
			customerId,
			owner: noteOwner,
			text: dutchExplanation,
			...(reportTools?.pilot === "full" && { pilot: "full" as const }),
		});
	if (!assisted) {
		expect(await attempt()).toEqual({ kind: "plain", text: dutchExplanation });
		expect(reportTools?.limit).toBeUndefined();
		return { ...typed, noteOwner, workRevision };
	}
	expect(reportTools?.limit).toBeGreaterThan(0);
	expect(reportTools?.pilot).toBe(pilot ? "full" : undefined);
	const draft = await attempt();
	if (draft.kind !== "draft") throw new Error("Missing proposal");
	expect(draft.times).toEqual(["Ik was er ongeveer een kwartier langer mee bezig dan gepland."]);
	const suggestions = new VisitSuggestions();
	suggestions.offer(draft);
	expect(suggestions.used).toHaveLength(1);
	const [part] = suggestions.used;
	expect(suggestions.take(part, true)).toBe(true);
	expect(suggestions.take(part, true)).toBe(false);
	const [finding] = suggestions.findings(unit);
	expect(suggestions.useFinding(finding)).toBe(true);
	const next = suggestions.followUp(0);
	if (!next?.unitId) throw new Error("Missing suggested unit");
	const reviewed = {
		work: draft.report,
		finding: finding.text,
		description: next.description,
		unitId: String(next.unitId),
		materialId: part.candidateIds[0],
		quantity: part.quantity,
	};
	expect(reviewed).toEqual(typed);
	return { ...reviewed, noteOwner, workRevision };
}

const stock = () =>
	rows<{ id: number; stock: number }>(
		"select id,stock from material where id in (?,?) order by id",
		[roller, seal],
	);

test.each(["manual", "demo", "pilot"])(
	"D-17 from departure to signed customer PDF (%s)",
	async (mode) => {
		const assisted = mode !== "manual";
		const pilot = mode === "pilot";
		const number = "D17-" + mode.toUpperCase();
		const { id, day, point, checklist } = await visit(number);
		const provider = vi.fn(fakeWorkDraftProvider);
		workDraftProviders.set(org, provider);
		if (mode === "demo") WORK_DRAFT_TENANTS.push(org);
		if (pilot) {
			WORK_REPORT_PILOT_SLUGS.push(
				await value<string>("select slug from organization where id=?", [org]),
			);
			vi.spyOn(env, "WORK_REPORT_PILOT_API_KEY", "get").mockReturnValue("synthetic-key");
			// Exercise the real pilot adapter and its temporary references, offline.
			vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
				const input = JSON.parse(JSON.parse(init.body).messages[0].content);
				const text = await provider(input, new AbortController().signal);
				return Response.json({
					content: [{ type: "text", text }],
					stop_reason: "end_turn",
					usage: { input_tokens: 400, output_tokens: 150 },
				});
			});
		}
		const before = await stock();
		const original = String(id);
		const next = await as(
			actor,
			async () => {
				freezeNow(day.add({ hours: 8 }));
				expect(await submit(setOut, { id: original })).toMatchObject({ status: 200 });
				freezeNow(day.add({ hours: 8, minutes: 20 }));
				expect(await submit(startWork, { id: original })).toMatchObject({ status: 200 });
				freezeNow(day.add({ hours: 9, minutes: 50 }));
				const plan = await choices(number, assisted, pilot);
				expect(provider).toHaveBeenCalledTimes(assisted ? 1 : 0);
				if (assisted)
					expect(provider.mock.calls[0][0]).toEqual({
						text: dutchExplanation,
						language: "nl",
						units: [{ id: pilot ? "u0" : String(unit), label: expect.stringContaining("D-17") }],
						parts: expect.arrayContaining([
							{
								id: pilot ? expect.stringMatching(/^p[0-9]+$/) : String(roller),
								label: "Looprol (R-17)",
								unit: "pcs",
								whole: true,
							},
						]),
					});
				expect(await stock()).toEqual(before);
				expect(await value("select count(*) from order_time where order_id=?", [id])).toBe(0);
				const saved = await submit(saveWorkPerformed, {
					id: original,
					customerId: String(customerId),
					owner: plan.noteOwner,
					revision: String(plan.workRevision),
					text: plan.work,
				});
				expect(saved.status).toBe(200);
				expect(
					await submit(saveFieldMaterials, {
						id: original,
						baseline: lineSnapshot([]),
						lines: [{ materialId: plan.materialId, quantity: plan.quantity }],
					}),
				).toMatchObject({ status: 200 });
				// The Checklists portal spec exercises its own commands. Use the same completed
				// result here so this module never imports that module’s private forms.
				await rows("update checklist_result set result='nok', remark=? where id=?", [
					plan.finding,
					point,
				]);
				await rows(
					"update checklist set status='completed', completed_at=?, completed_by=? where id=?",
					[Temporal.Now.instant().epochMilliseconds / 1000, await engineerIdOf(actor), checklist],
				);
				const request = {
					kind: "unit",
					id: plan.unitId,
					sourceOrderId: original,
					description: plan.description,
					type: "repair",
					clientKey: crypto.randomUUID(),
					...(assisted ? {} : { pointId: String(point) }),
				};
				const made = await submit(followUp, request);
				if (!made.data) throw new Error("Missing follow-up");
				expect(await submit(followUp, request)).toMatchObject({ status: 200, data: made.data });
				expect(
					await submit(saveOrderTime, {
						orderId: original,
						day: currentDay().toString(),
						workStart: "08:20",
						workEnd: "09:50",
						travelToMinutes: 20,
						distanceTo: 14,
					}),
				).toMatchObject({ status: 200 });
				const signing = await data(getMyOrder, number);
				expect(signing.workPerformed).toBe(manual.work);
				expect(signing.order.laborHours).toBe(1.5);
				expect(signing.time).toMatchObject([
					{ workStart: "08:20", workEnd: "09:50", travelToMinutes: 20, distanceTo: 14 },
				]);
				const finish = () =>
					submit(completeWork, {
						id: original,
						reviewedWork: String(signing.workRevision),
						signerName: "Robin Customer",
						signature: drawn,
						engineerSignature: drawn,
					});
				expect(await finish()).toMatchObject({ status: 200 });
				expect(await finish()).toMatchObject({ status: 400 });
				expect(
					await value(
						"select count(*) from activity where subject_type='order' and subject_id=? and action='completed'",
						[original],
					),
				).toBe(1);
				expect(
					await value("select count(*) from order_creation where client_key=?", [
						request.clientKey,
					]),
				).toBe(1);
				return made.data;
			},
			{ locale: "nl" },
		);
		expect(await value("select count(*) from order_note where order_id=?", [id])).toBe(0);
		expect(
			await rows("select material_id,quantity from stock_movement where order_id=?", [id]),
		).toEqual([{ material_id: roller, quantity: -2 }]);
		expect(await stock()).toEqual([{ id: roller, stock: before[0].stock - 2 }, before[1]]);
		await as(north.member, async () => {
			const visit = await data(getOrder, number);
			expect(visit.signoff?.signature).toBeTruthy();
			expect(visit.signoff?.engineerSignature).toBeTruthy();
			expect(visit.order.laborHours).toBe(1.5);
			expect(visit.time).toHaveLength(1);
			const made = await data(getOrder, next);
			expect(made.order).toMatchObject({
				status: "awaiting_acceptance",
				description: manual.description,
			});
			expect(made.order.units.map((item) => item.id)).toEqual([unit]);
			const check = await data(getWorkCheck, number);
			expect(check?.requested.map((item) => item.number)).toEqual([next]);
			expect(check?.followUp).toBeNull();
		});
		await as(north.customer, async () => {
			const signed = await data(getPortalOrder, number);
			expect(signed.order.status).toBe("completed");
			expect(signed.workPerformed).toBe(manual.work);
			const pdf = await serveWorkOrder(original);
			const text = pdfTexts(new Uint8Array(await pdf.arrayBuffer())).join(" ");
			expect(text).toContain(manual.work);
			expect(text).toContain("Robin Customer");
			expect(text).toContain("Looprol (R-17)");
			expect(text).toContain("2 pcs");
			expect(text).not.toContain("S-17");
			expect(text).not.toContain(next);
			expect(text).not.toContain(dutchExplanation);
			expect(text).toContain(formatMinutes(90));
			expect(text).toContain(manual.finding);
			expect(text).not.toContain("PRIVATE");
			expect(text).not.toContain(manual.description);
			expect(text).not.toContain("kwartier");
		});
	},
);
