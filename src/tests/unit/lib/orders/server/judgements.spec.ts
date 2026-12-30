import * as env from "$app/env/private";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

import { cacheJudgements, PAUSE_AFTER_FAILURE_MS } from "#lib/orders/server/judgements.ts";
import { triageReport } from "#lib/orders/server/triage.ts";
import { checkWorkOrder } from "#lib/orders/server/work-check.ts";
import { as, north, organizationId, rows, south, value } from "#unit/lib/server/harness/index.ts";
import { drawn } from "#unit/signature.test-support.ts";

const create = vi.hoisted(() => vi.fn());
vi.mock("@anthropic-ai/sdk", () => ({
	default: class {
		messages = { create };
	},
}));

const tenant = organizationId("north");
async function job(number: string, hours = 1, status = "completed") {
	return value<number>(
		`insert into "order" (organization_id, customer_id, number, type, status, priority, description, labor_hours)
		 select organization_id, id, ?, 'other', ?, 'normal', ?, ? from customer where organization_id = ? limit 1 returning id`,
		[number, status, number, hours, tenant],
	);
}

function reply(answer: object) {
	return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(answer) }] };
}
const proposal = {
	priority: "high",
	reason: "Unsafe",
	callNow: true,
	briefing: "Inspect",
	estimatedHours: 1,
	parts: [],
};
const accepted = {
	summary: "Checked",
	verdict: "ok",
	points: [],
	followUp: { needed: false, description: "", priority: "normal", parts: [] },
};

/** The tests' clock only goes on: a pause one of them started is over in the next. */
let now = Date.now();
function wait(ms: number) {
	now += ms;
	vi.setSystemTime(now);
}
afterEach(() => {
	vi.useRealTimers();
});

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	wait(PAUSE_AFTER_FAILURE_MS);
	create.mockReset();
	vi.spyOn(env, "ANTHROPIC_API_KEY", "get").mockReturnValue("stub");
});

test("triage retries a failed request and keeps the successful proposal", async () => {
	await job("REPORT", 0, "awaiting_acceptance");
	create.mockRejectedValueOnce(new Error("offline")).mockResolvedValue(reply(proposal));
	const read = () => as(north.owner, () => triageReport("REPORT"));
	expect(await read()).toMatchObject({ source: "rules", priority: "normal" });
	wait(PAUSE_AFTER_FAILURE_MS);
	expect(await read()).toMatchObject({ source: "claude", priority: "high" });
	expect(await read()).toMatchObject({ source: "claude", reason: "Unsafe" });
	expect(create).toHaveBeenCalledTimes(2);
});

test("work checks retry a failed request and keep the successful judgement", async () => {
	await job("RETRY");
	create.mockRejectedValueOnce(new Error("offline")).mockResolvedValue(reply(accepted));
	const read = () => as(north.owner, () => checkWorkOrder("RETRY"));
	expect(await read()).toMatchObject({ source: "rules" });
	wait(PAUSE_AFTER_FAILURE_MS);
	const checked = await read();
	expect(checked).toMatchObject({ source: "claude", summary: "Checked" });
	expect(await read()).toEqual(checked);
	expect(create).toHaveBeenCalledTimes(2);
});

test("a failed request pauses both assistants, but not what Claude already judged", async () => {
	await job("JUDGED", 0, "awaiting_acceptance");
	await job("FAILED", 0, "awaiting_acceptance");
	await job("PAUSED");
	const triage = (number: string) => as(north.owner, () => triageReport(number));
	create.mockResolvedValueOnce(reply(proposal)).mockRejectedValueOnce(new Error("offline"));
	expect(await triage("JUDGED")).toMatchObject({ source: "claude" });
	expect(await triage("FAILED")).toMatchObject({ source: "rules" });

	create.mockResolvedValue(reply(accepted));
	wait(PAUSE_AFTER_FAILURE_MS - 1);
	expect(await triage("FAILED")).toMatchObject({ source: "rules" });
	expect(await as(north.owner, () => checkWorkOrder("PAUSED"))).toMatchObject({ source: "rules" });
	expect(await triage("JUDGED")).toMatchObject({ source: "claude" });
	expect(create).toHaveBeenCalledTimes(2);

	wait(1);
	expect(await as(north.owner, () => checkWorkOrder("PAUSED"))).toMatchObject({ source: "claude" });
});

test("triage discards incomplete or malformed responses, even with a valid priority", async () => {
	await job("MALFORMED", 0, "awaiting_acceptance");
	const read = () => as(north.owner, () => triageReport("MALFORMED"));
	for (const response of [
		{ ...reply(proposal), stop_reason: "max_tokens" },
		{ stop_reason: "end_turn", content: [] },
		{ stop_reason: "end_turn", content: [{ type: "text", text: "{" }] },
		reply({ priority: "high" }),
		reply({ ...proposal, priority: "unknown" }),
		reply({ ...proposal, parts: [3] }),
	]) {
		create.mockResolvedValueOnce(response);
		expect(await read()).toMatchObject({ source: "rules", priority: "normal" });
	}
	create.mockResolvedValueOnce(reply(proposal));
	expect(await read()).toMatchObject({ source: "claude", priority: "high" });
});

test("work checks reject malformed points and follow-ups before caching", async () => {
	await job("MALFORMED-CHECK");
	const read = () => as(north.owner, () => checkWorkOrder("MALFORMED-CHECK"));
	for (const malformed of [
		{ ...accepted, verdict: "unknown" },
		{ ...accepted, points: null },
		{ ...accepted, points: [{ topic: "record", verdict: "ok", reason: "Fine" }] },
		{ ...accepted, followUp: null },
		{ ...accepted, followUp: { ...accepted.followUp, needed: true, description: 42 } },
	]) {
		create.mockResolvedValueOnce(reply(malformed));
		expect(await read()).toMatchObject({ source: "rules" });
	}
	create.mockResolvedValueOnce(
		reply({
			...accepted,
			followUp: { needed: true, description: "  Repair  ", priority: "high", parts: ["Spring"] },
		}),
	);
	expect(await read()).toMatchObject({
		source: "claude",
		followUp: { description: "Repair", priority: "high", parts: ["Spring"] },
	});
});

test("without a key both assistants use rules", async () => {
	vi.restoreAllMocks();
	await job("NO-KEY");
	expect(await as(north.owner, () => triageReport("NO-KEY"))).toMatchObject({ source: "rules" });
	expect(await as(north.owner, () => checkWorkOrder("NO-KEY"))).toMatchObject({ source: "rules" });
	expect(create).not.toHaveBeenCalled();
});

test("work checks judge the current benchmark, signature and note text", async () => {
	await rows(`update "order" set type = 'repair' where organization_id = ? and type = 'other'`, [
		tenant,
	]);
	const id = await job("CHECK", 2);
	await job("ONE", 1);
	await job("TWO", 2);
	const user = await value<string>("select id from user where email = ?", [north.owner.email]);
	await rows(
		"insert into order_note (organization_id, order_id, user_id, text, created_at) values (?, ?, ?, 'Inspected', 2000000000)",
		[tenant, id, user],
	);
	create.mockImplementation(({ messages }) => reply({ ...accepted, summary: messages[0].content }));
	async function check(sample: number, expected: number | null, signedOff: boolean, note: string) {
		const result = await as(north.owner, () => checkWorkOrder("CHECK"));
		expect(result).toMatchObject({
			hours: { sample, expected },
			verdict: signedOff ? "ok" : "attention",
			source: "claude",
		});
		expect(JSON.parse(result!.summary!)).toMatchObject({
			hours: { sample, expected },
			signedOff,
			notes: [note],
		});
	}
	await check(2, null, false, "Inspected");
	await job("THREE", 3);
	await check(3, 2, false, "Inspected");
	await rows(
		`insert into order_signoff (order_id, organization_id, signer_name, signature, user_id, signed_at, engineer_name, engineer_signature) values (?, ?, 'Bram', ?, ?, 2000000000, 'Erik', ?)`,
		[id, tenant, drawn, user, drawn],
	);
	await check(3, 2, true, "Inspected");
	await rows("update order_note set text = 'Repaired' where order_id = ?", [id]);
	await check(3, 2, true, "Repaired");
	expect(create).toHaveBeenCalledTimes(4);
});

test("identical prompts stay separate by tenant and locale", async () => {
	const ask = vi
		.fn<() => Promise<string>>()
		.mockResolvedValueOnce("North")
		.mockResolvedValueOnce("South")
		.mockResolvedValueOnce("Noord");
	const judge = cacheJudgements(ask);
	const read = () => judge({ report: "Dock 1" });
	expect(await as(north.owner, read)).toBe("North");
	expect(await as(south.owner, read)).toBe("South");
	expect(await as(north.owner, read, { locale: "nl" })).toBe("Noord");
	expect(await as(north.owner, read)).toBe("North");
	expect(ask).toHaveBeenCalledTimes(3);
});

test("identical prompts share an in-flight call", async () => {
	const pending = Promise.withResolvers<string>();
	const ask = vi.fn(() => pending.promise);
	const judge = cacheJudgements(ask);
	await as(north.owner, async () => {
		const first = judge({ report: "Dock 1" });
		const second = judge({ report: "Dock 1" });
		expect(ask).toHaveBeenCalledTimes(1);
		pending.resolve("Safe");
		expect(await Promise.all([first, second])).toEqual(["Safe", "Safe"]);
	});
});
