import fc from "fast-check";
import { describe, expect, test } from "vite-plus/test";

import {
	actionsForRow,
	applicability,
	type BulkAction,
	summarizeBulkResult,
} from "#lib/components/data-table/bulk-actions.ts";
import { bulkSelection } from "#lib/components/data-table/bulk-selection.svelte.ts";

interface Row {
	number: string;
	status: "open" | "invoiced";
	customer: number;
}

const rows: Row[] = [
	{ number: "ORD-1", status: "open", customer: 1 },
	{ number: "ORD-2", status: "invoiced", customer: 1 },
	{ number: "ORD-3", status: "open", customer: 2 },
];

const notInvoiced: Pick<BulkAction<Row>, "skip"> = {
	skip: (row) => (row.status === "invoiced" ? `${row.number} is invoiced` : undefined),
};

describe("selecting every match", () => {
	const rows = [{ id: "1" }, { id: "2" }];
	const where = { q: "pump" };
	const matching = { key: "pump", count: 40, where };

	test("a rejected action releases the bar for another action", async () => {
		const scope = bulkSelection(() => ({ rows, selection: {}, allLoaded: false }));
		const pending = Promise.withResolvers<void>();
		const result = scope.run(() => pending.promise);
		expect(scope.busy).toBe(true);
		pending.reject(new Error("offline"));
		await expect(result).rejects.toThrow("offline");
		expect(scope.busy).toBe(false);
	});

	test("only an explicit request targets the query, and a row action always targets one id", () => {
		const selection = { 1: true, 2: true };
		const scope = bulkSelection(() => ({ rows, selection, allLoaded: true, matching }));
		expect(scope.target()).toEqual({ ids: [1, 2] });
		scope.selectMatching();
		expect(scope.target()).toEqual({ matching: where });
		expect(scope.count).toBe(40);
		expect(scope.target(rows[1])).toEqual({ ids: [2] });
		scope.clear();
		expect(scope.count).toBe(2);
	});

	test("only an explicit new request can widen the target after a row or query changes", () => {
		const edit = fc.constantFrom("1", "2", "all", "clear", "filter");
		fc.assert(
			fc.property(fc.array(edit, { minLength: 1, maxLength: 25 }), (edits) => {
				let selected: Record<string, boolean> = { 1: true, 2: true };
				let query = matching;
				const current = () => rows.filter((row) => selected[row.id]);
				const scope = bulkSelection(() => ({
					rows: current(),
					selection: selected,
					allLoaded: current().length === rows.length,
					matching: query,
				}));
				scope.selectMatching();
				let all = true;
				for (const edit of edits) {
					if (edit === "all") {
						scope.selectMatching();
						all = current().length === rows.length;
					} else {
						all = false;
						if (edit === "clear") scope.clear();
						else if (edit === "filter") {
							const q = query.key + "s";
							query = { ...matching, key: q, where: { q } };
						} else selected = { ...selected, [edit]: !selected[edit] };
					}
					const ids = current().map((row) => Number(row.id));
					expect(scope.target()).toEqual(all ? { matching: query.where } : { ids });
					expect(scope.count).toBe(all ? query.count : ids.length);
					expect(scope.canSelectMatching).toBe(!all && ids.length === rows.length);
				}
			}),
			{ examples: [[["1", "1", "all", "filter", "all", "clear"]], [["2", "all", "2"]]] },
		);
	});

	test("only offers more than the loaded rows, up to the bulk limit, for the current query", () => {
		const selection = { 1: true, 2: true };
		let query = matching;
		const scope = bulkSelection(() => ({ rows, selection, allLoaded: true, matching: query }));
		scope.selectMatching();
		query = { ...matching, key: "valve" };
		expect(scope.allMatching).toBe(false);
		for (const count of [2, 501]) {
			query = { ...matching, count };
			expect(scope.canSelectMatching).toBe(false);
			expect(scope.target()).toEqual({ ids: [1, 2] });
		}
	});
});

describe("which selected rows an action applies to", () => {
	test("all of them, without a rule", () => {
		const result = applicability({}, rows);
		expect(result.applies).toEqual(rows);
		expect(result.skipped).toEqual([]);
		expect(result.disabled).toBeUndefined();
	});

	test("those its rule doesn't skip, with the reason for the others", () => {
		const result = applicability(notInvoiced, rows);
		expect(result.applies.map((row) => row.number)).toEqual(["ORD-1", "ORD-3"]);
		expect(result.skipped).toEqual([{ row: rows[1], reason: "ORD-2 is invoiced" }]);
		expect(result.disabled).toBeUndefined();
	});

	test("none: it's disabled, with the first row's reason", () => {
		const result = applicability(notInvoiced, [rows[1]]);
		expect(result.applies).toEqual([]);
		expect(result.disabled).toBe("ORD-2 is invoiced");
	});

	test("a rule on the selection as a whole disables it, whatever the rows", () => {
		const oneCustomer: Pick<BulkAction<Row>, "disabled"> = {
			disabled: (selected) =>
				new Set(selected.map((row) => row.customer)).size > 1 ? "One customer" : undefined,
		};
		expect(applicability(oneCustomer, rows).disabled).toBe("One customer");
		expect(applicability(oneCustomer, rows.slice(0, 2)).disabled).toBeUndefined();
	});

	test("with all matching rows selected, the shown ones don't disable it", () => {
		expect(applicability(notInvoiced, [rows[1]], true).disabled).toBeUndefined();
	});

	test("an action that can't act on all matching rows is disabled then", () => {
		const result = applicability({ ...notInvoiced, matching: false }, rows, true);
		expect(result.disabled).toBe("Not for all matching rows: select rows on this page instead");
		expect(applicability({ matching: false }, rows).disabled).toBeUndefined();
	});
});

describe("how a result reads", () => {
	test("everything done", () => {
		expect(summarizeBulkResult({ done: 7, skipped: [], missing: 0 })).toEqual({
			tone: "success",
			title: "7 updated",
			details: [],
		});
	});

	test("with what was done", () => {
		const deleted = summarizeBulkResult(
			{ done: 2, skipped: [], missing: 0 },
			({ count }) => `${count} deleted`,
		);
		expect(deleted.title).toBe("2 deleted");
	});

	test("some skipped: the reasons, with the record's label where they lack it", () => {
		const summary = summarizeBulkResult({
			done: 7,
			skipped: [
				{ label: "ORD-2", reason: "ORD-2 is invoiced" },
				{ label: "MAT-9", reason: "It's used on 3 orders" },
			],
			missing: 0,
		});
		expect(summary).toEqual({
			tone: "warning",
			title: "7 updated, 2 skipped",
			details: ["ORD-2 is invoiced", "MAT-9: It's used on 3 orders"],
		});
	});

	test("nothing to do: all were as asked", () => {
		expect(summarizeBulkResult({ done: 0, skipped: [], missing: 0 })).toEqual({
			tone: "info",
			title: "Nothing changed",
			details: [],
		});
	});

	test("nothing done", () => {
		const summary = summarizeBulkResult({
			done: 0,
			skipped: [{ label: "ORD-2", reason: "ORD-2 is invoiced" }],
			missing: 1,
		});
		expect(summary.tone).toBe("error");
		expect(summary.title).toBe("1 skipped, 1 not found");
	});

	test("records not found (deleted meanwhile, or not the tenant's)", () => {
		const summary = summarizeBulkResult({ done: 3, skipped: [], missing: 2 });
		expect(summary).toEqual({ tone: "warning", title: "3 updated, 2 not found", details: [] });
	});

	test("lists the first five reasons and counts the rest", () => {
		const skipped = Array.from({ length: 8 }, (_, i) => ({
			label: `ORD-${i}`,
			reason: `ORD-${i} is invoiced`,
		}));
		const { details } = summarizeBulkResult({ done: 0, skipped, missing: 0 });
		expect(details).toHaveLength(6);
		expect(details.at(-1)).toBe("and 3 more");
	});

	test("formats the numbers", () => {
		expect(summarizeBulkResult({ done: 1234, skipped: [], missing: 0 }).title).toBe(
			"1,234 updated",
		);
	});
});

describe("which actions a row's menu offers", () => {
	const action = (id: string, rules: Partial<BulkAction<Row>> = {}): BulkAction<Row> => ({
		id,
		label: () => id,
		run: async () => ({ done: 1, skipped: [], missing: 0 }),
		...rules,
	});

	test("those that apply to the row", () => {
		const actions = [action("assign", notInvoiced), action("delete")];
		expect(actionsForRow(actions, rows[0]).map((a) => a.id)).toEqual(["assign", "delete"]);
		expect(actionsForRow(actions, rows[1]).map((a) => a.id)).toEqual(["delete"]);
	});

	test("not those the row rules out as a whole", () => {
		const firstCustomer = action("invoice", {
			disabled: (selection) =>
				selection.every((row) => row.customer === 1) ? undefined : "Another customer",
		});
		expect(actionsForRow([firstCustomer], rows[0])).toEqual([firstCustomer]);
		expect(actionsForRow([firstCustomer], rows[2])).toEqual([]);
	});

	test("not those that opt out of rows", () => {
		expect(actionsForRow([action("merge", { row: false })], rows[0])).toEqual([]);
	});

	test("those that don't act on all matching rows still act on one", () => {
		expect(actionsForRow([action("invoice", { matching: false })], rows[0])).toHaveLength(1);
	});
});

describe("how a result reads for a single row", () => {
	const deleted = ({ count }: { count: string }) => `${count} deleted`;

	test("done: names the row", () => {
		expect(summarizeBulkResult({ done: 1, skipped: [], missing: 0 }, undefined, "ORD-1")).toEqual({
			tone: "success",
			title: "ORD-1 updated",
			details: [],
		});
		expect(summarizeBulkResult({ done: 1, skipped: [], missing: 0 }, deleted, "ORD-1").title).toBe(
			"ORD-1 deleted",
		);
	});

	test("as asked already: doesn't say it was updated", () => {
		expect(summarizeBulkResult({ done: 0, skipped: [], missing: 0 }, deleted, "ORD-1")).toEqual({
			tone: "info",
			title: "ORD-1 was like this already",
			details: [],
		});
	});

	test("skipped: says why", () => {
		const skipped = (reason: string) =>
			summarizeBulkResult(
				{ done: 0, skipped: [{ label: "ORD-2", reason }], missing: 0 },
				undefined,
				"ORD-2",
			);
		expect(skipped("ORD-2 is invoiced")).toEqual({
			tone: "error",
			title: "ORD-2 is invoiced",
			details: [],
		});
		expect(skipped("It's used on orders").title).toBe("ORD-2: It's used on orders");
	});

	test("not found (deleted meanwhile, or not the tenant's)", () => {
		expect(summarizeBulkResult({ done: 0, skipped: [], missing: 1 }, undefined, "ORD-3")).toEqual({
			tone: "error",
			title: "ORD-3 not found",
			details: [],
		});
	});
});
