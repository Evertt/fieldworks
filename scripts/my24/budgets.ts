import { Temporal } from "temporal-polyfill";

import type { OwnerOf } from "./people.ts";
import type { Plan } from "./plan.ts";
import { instant, lookup, money, required, scaled, type Row } from "./source.ts";

/** Equipment.latest_state uses the highest manual id, ignoring newer checklists. */
export function replacementDates(p: Plan) {
	const manual = new Map<string, Row>();
	// readSource sorts each table by ascending numeric id.
	p.each("equipment_equipmentstate", (row) => {
		if (!row.source) manual.set(row.equipment_id, row);
	});
	return (id: string) => {
		const state = manual.get(id);
		if (!state) return null;
		p.include(state);
		const months = scaled(required(state.replace_months, "replacement months"));
		if (months < 0) throw Error("negative replacement interval");
		return Temporal.Instant.fromEpochMilliseconds(instant(state.created) * 1000)
			.toZonedDateTimeISO(p.source.manifest.zone)
			.toPlainDate()
			.add({ months })
			.toString();
	};
}

/** Undated maintenance tariffs are estimates in each exported year, never invoice items. */
export function budgets(p: Plan, ownerOf: OwnerOf) {
	const contracts = new Map<string, Row>();
	const contributors = new Set<Row>();

	const estimates = new Map<string, number>();
	p.each("customer_maintenancecontract", (row) => {
		required(row.customer_id, "contract customer");
		contracts.set(row.id, row);
	});
	p.each("customer_maintenanceequipment", (row) => {
		if (!row.contract_id) {
			p.skip("no contract", "maintenance item " + row.id + " has no contract");
			return;
		}
		const contract = lookup(contracts, row.contract_id, "maintenance contract");
		const source = contract.customer_id;
		contributors.add(row);
		contributors.add(contract);
		const rate = money(row, "tariff");
		const times = scaled(required(row.times_per_year, "times per year"));
		const total = (estimates.get(source) ?? 0) + rate * times;
		if (rate < 0 || times < 0 || !Number.isSafeInteger(total))
			throw Error("invalid annual maintenance estimate");
		estimates.set(source, total);
	});
	if (estimates.size && !p.source.data.company_budget.length)
		p.review.push("No annual budgets for maintenance estimates. Set up contracts separately.");
	p.each("company_budget", (row) => {
		for (const input of contributors) p.include(input);
		const year = scaled(required(row.year, "budget year"));
		required(row.amount, "budget amount");
		const amount = money(row, "amount");
		if (year < 2000 || year > 2100 || amount < 0) throw Error("invalid budget year or amount");
		p.put("annual_budget", row.id, { year, amount, customer_id: null });
		for (const [customer, maintenance] of estimates) {
			const owner = ownerOf({ customer_id: customer });
			p.put("annual_budget", row.id + "/customer:" + customer, {
				customer_id: owner.customer,
				year,
				maintenance,
			});
		}
		p.review.push(
			"Budget " +
				year +
				" excludes partner contracts. Review other maintenance before adding billable contracts.",
		);
	});
}
