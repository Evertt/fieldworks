/**
 * The service contracts module's contributions (see `#lib/server/extensions.ts`): contracts make
 * the work they include free of charge in an order's price, flag orders whose response is at risk,
 * offer their monthly fees to invoicing, when the tenant has it (contracts enhance invoicing), and
 * keep a deleted contract from coming back when another covers its units by now. The rules themselves are in
 * `../coverage.ts` and `../billing.ts`.
 */
import { and, eq, gte, lte } from "drizzle-orm";

import { accessRules } from "#lib/access/extensions.ts";
import { annualFees } from "#lib/customers/extensions.ts";
import { formatDate, formatDateTime } from "#lib/i18n/format.ts";
import { adjustPrices, type OrderFacts, type OrderTag, tag } from "#lib/orders/extensions.ts";
import { searchSources } from "#lib/search/extensions.ts";
import { inTenant } from "#lib/server/auth/session.ts";
import { db } from "#lib/server/db/index.ts";
import { contribute, defineServerModule } from "#lib/server/extensions.ts";
import { restoring } from "#lib/undo/extensions.ts";
import { billableItems } from "#modules/invoices/api/extensions.ts";

import { coveredAmount, coveredBy, includedLabel, responseDeadline } from "../coverage.ts";
import { contractLabels } from "../labels.ts";
import { contractAccess } from "./access.ts";
import { contractMonths, monthlyFee } from "./billing.ts";
import { type Coverage, coverageOf, refuseOverlap } from "./contracts.ts";
import { contractRecords } from "./records.ts";
import { contract } from "./schema.ts";

/** The badge for a covered order whose response is at risk or overdue. */
function responseTag(
	order: OrderFacts,
	coverage: Coverage,
	now: Temporal.Instant,
): OrderTag | undefined {
	const deadline = responseDeadline(order, coverage.responseHours, now);
	if (!deadline) return undefined;
	const detail = m.contracts_respond_by_detail({
		due: formatDateTime(deadline.due),
		number: coverage.number,
	});
	if (deadline.state === "overdue")
		return { label: m.contracts_sla_overdue(), tone: "danger", detail };
	if (deadline.state === "at_risk")
		return { label: m.contracts_sla_at_risk(), tone: "warning", detail };
	return undefined;
}

export default defineServerModule("contracts", [
	contribute(searchSources, () => [
		{ section: "contracts", subject: "contract", records: contractRecords() },
	]),
	contribute(accessRules, () => contractAccess),
	contribute(restoring, refuseOverlap),
	contribute(annualFees, async ({ customerId, period: { from, to } }) => {
		const terms = await billableTerms(customerId, from, to);
		return terms.reduce(
			(sum, term) => sum + contractMonths(term, from, to).length * term.monthlyFee,
			0,
		);
	}),
	contribute(adjustPrices, async (orders) => {
		const coverage = await coverageOf(orders);
		return new Map(
			orders.flatMap((order) => {
				const covering = coverage.get(order.id);
				const costs = order.costs.reduce((sum, cost) => sum + cost.amount, 0);
				const price = { labor: order.labor, costs };
				const amount = covering ? coveredAmount(covering.level, price) : 0;
				if (!covering || !amount) return [];
				const adjustment = {
					label: coveredBy(covering),
					detail: m.contracts_included_detail({ included: includedLabel(covering.level) }),
					amount: -amount,
				};
				return [[order.id, [adjustment]]];
			}),
		);
	}),

	contribute(tag, async ({ orders, now }) => {
		const coverage = await coverageOf(orders);
		return new Map(
			orders.flatMap((order) => {
				const covering = coverage.get(order.id);
				const found = covering && responseTag(order, covering, now);
				return found ? [[order.id, [found]]] : [];
			}),
		);
	}),

	// A month's fee for each month of the customer's contracts.
	contribute(billableItems, async ({ customerId, period: { from, until } }) => {
		const found = await billableTerms(customerId, from, until);
		return found.flatMap((term) =>
			contractMonths(term, from, until).map((month) =>
				// Stored on the invoice line, in the language of whoever bills it.
				monthlyFee(term, month, {
					description: m.contracts_fee_description({
						number: term.number,
						level: contractLabels.label("contractLevel", term.level),
					}),
					detail: m.contracts_fee_detail({
						from: formatDate(month.startsOn),
						until: formatDate(month.endsOn),
					}),
				}),
			),
		);
	}),
]);

/** The budget and invoice must count the same contract months. */
function billableTerms(
	customerId: number | null,
	from: Temporal.PlainDate,
	until: Temporal.PlainDate,
) {
	return db
		.select({
			id: contract.id,
			number: contract.number,
			level: contract.level,
			startsOn: contract.startsOn,
			endsOn: contract.endsOn,
			monthlyFee: contract.monthlyFee,
		})
		.from(contract)
		.where(
			and(
				customerId === null ? undefined : eq(contract.customerId, customerId),
				inTenant(contract),
				lte(contract.startsOn, until),
				gte(contract.endsOn, from),
			),
		);
}
