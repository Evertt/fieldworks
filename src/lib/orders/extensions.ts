/**
 * The orders' extension points: where modules take part in costing, pricing, badging and saving
 * orders (see `#lib/server/extensions.ts`), on an order's page, in its form and in the orders
 * list's selection (see `#lib/extensions/define.ts`). Each hook has one caller in
 * `#lib/orders/server/`: `priceOrders()` (`pricing.ts`, for `costs` and `adjustPrices`),
 * `tagOrders()`, `orderCommitted()` and `saveOrderParts()` (`hooks.ts`). Isomorphic, so the types
 * are also there for the pages that show costs, tags and adjustments.
 */
import {
	bulkRows,
	defineCollector,
	defineEvent,
	defineFormSlot,
	defineRecordPoints,
	defineSaveHook,
	defineSlot,
	slotProps,
} from "#lib/extensions/define.ts";
import type { FormPartsOutput } from "#lib/extensions/form-parts.ts";
import type { OrderStatus, OrderType } from "#lib/models.ts";
// Only the types: this file is isomorphic.
import type { Runner, Transaction } from "#lib/server/db/index.ts";
import type { Problem } from "#lib/server/refused.ts";

import type { OrderVerb } from "./lifecycle.ts";

/** An order as a module's bulk action sees a selected row of the orders list. */
export interface OrderBulkRow {
	id: number;
	number: string;
	status: OrderStatus;
	customer: { id: number; code: string; name: string };
}

/** What a module gets to know about an order. All of the current tenant's. */
export interface OrderFacts {
	id: number;
	type: OrderType;
	status: OrderStatus;
	/** The units it's about, in their order (`withUnitIds()` adds them to orders); often one. */
	equipmentIds: readonly number[];
	createdAt: Temporal.Instant;
}

/**
 * Something an order costs besides labour, as one of the tenant's modules adds it: e.g. the
 * materials used on it. In cents.
 */
export interface OrderCost {
	/** What it is, e.g. "Materials". */
	label: string;
	amount: number;
	/**
	 * What it's made of, when the caller asks for items (a page that shows an order or a few): e.g.
	 * a line per material, with links to the materials.
	 */
	items?: OrderCostItem[];
	/** Shown in place of the items when there are none, e.g. "No materials on this order." */
	empty?: string;
	/**
	 * Why the amount isn't final yet, e.g. a part without a price. Invoicing refuses the
	 * order until it is.
	 */
	open?: string;
}

/** One of the things a cost is made of, as an order's page lists it. In cents. */
export interface OrderCostItem {
	/** Unique among the cost's items. */
	key: string;
	label: string;
	/** A second line under the label, e.g. a material's SKU. */
	detail?: string;
	/**
	 * The record it is, to link the label to its page the way the activity log links it
	 * (`subjectHref()` in `#lib/activity/subjects.ts`), e.g. `{ type: "material", … }`.
	 */
	subject?: { type: string; id: string; label: string };
	/** Formatted with its unit, e.g. "2.5 m". */
	quantity: string;
	/** None while it has no price yet; it then counts for nothing. */
	unitPrice: number | null;
	amount: number;
}

/** An order with its price before adjustments, in cents. */
export interface PricedOrderFacts extends OrderFacts {
	labor: number;
	/** What the modules add to it besides labour (`costs`). */
	costs: OrderCost[];
}

/** What happened to an order that core has saved. */
export interface OrderChange {
	number: string;
}

/**
 * A badge a module puts next to an order's status, on the order's page and in the orders table,
 * e.g. a response time about to be missed.
 */
export interface OrderTag {
	label: string;
	/** `warning` needs attention soon, `danger` now. */
	tone: "warning" | "danger";
	/** Shown on hover, e.g. the deadline. */
	detail?: string;
}

/**
 * A change a module makes to an order's price, shown as a line of its own on the order: e.g. work
 * a service contract includes. In cents; negative for a discount.
 */
export interface PriceAdjustment {
	label: string;
	/** A second line under the label, e.g. what's included. */
	detail?: string;
	amount: number;
}

/** Where a confirmed journey between customers counts. */
export const companyTravel = defineCollector<Runner, boolean>("orders.companyTravel", {
	onError: "fail",
});

/** The enabled Hours destination, writing only for the current engineer in the time transaction. */
export type RecordCompanyLeg = (
	tx: Transaction,
	leg: {
		previousSiteId: number;
		orderId: number;
		entryId?: number;
		day: Temporal.PlainDate;
		minutes: number;
		distance: number;
	},
) => Promise<void>;
export type CompanyTravelDestination = {
	record: RecordCompanyLeg;
	/** A day correction follows the visit. A reassignment leaves the drive with its original driver. */
	move: (
		tx: Transaction,
		visit: {
			entryId: number;
			engineerId: number;
			workerName: string;
			day: Temporal.PlainDate | null;
		},
	) => Promise<void>;
	checkUnlinked: (
		tx: Transaction,
		orderId: number,
		engineerId: number,
		day: Temporal.PlainDate,
	) => Promise<void>;
};
export const companyLeg = defineCollector<void, CompanyTravelDestination>("orders.companyLeg", {
	onError: "fail",
	now: true,
});

/**
 * What orders cost besides labour, by order id: a module's one cost per order, e.g. the materials
 * used on it. With `items`, also what each cost is made of, for a page that shows them. Asked
 * before `adjustPrices`, which gets the costs. A module that fails fails the pricing.
 */
export const costs = defineCollector<
	{ orders: OrderFacts[]; items: boolean },
	Map<number, OrderCost>
>("orders.costs", { onError: "fail" });

/**
 * Changes to orders' prices, by order id, e.g. the work a contract includes, as a discount. A
 * module that fails fails the pricing: a broken price must not quietly become a wrong total.
 */
export const adjustPrices = defineCollector<PricedOrderFacts[], Map<number, PriceAdjustment[]>>(
	"orders.adjustPrices",
	{ onError: "fail" },
);

/**
 * Badges for orders (at `now`), by order id, e.g. a response time about to be missed. A module
 * that fails is left out: the orders still show, without its badges.
 */
export const tag = defineCollector<
	{ orders: OrderFacts[]; now: Temporal.Instant },
	Map<number, OrderTag[]>
>("orders.tag", { onError: "skip" });

/**
 * What a module found on done orders that the office should look at, by order id, for the work
 * order check (`checkWorkOrder()` in `server/work-check.ts`): e.g. a checklist's rejected points
 * with the engineer's remark. Plain sentences, in the language they were written in. A module that
 * fails is left out: the check still runs, without its findings.
 */
export const findings = defineCollector<
	{ orders: OrderFacts[]; requested?: { orderId: number; unitId?: number; pointId?: number }[] },
	Map<number, string[]>
>("orders.findings", { onError: "skip" });

/** A part of the work order as a PDF: a heading, and lines of what was done or found. */
export interface WorkOrderPart {
	heading: string;
	/** A line under the heading, e.g. the norm a unit was inspected by. */
	detail?: string;
	/** Each with what it came to on the right, and a remark below it. */
	lines: { text: string; value?: string; remark?: string | null }[];
	/** Written below the lines, e.g. the engineer's advice. */
	closing?: string | null;
}

/**
 * What a module puts on an order's work order (`server/work-order-pdf.ts`), which the customer
 * reads: e.g. the materials used, without their prices, or a unit's checklist. Only about the units
 * asked for, the ones its reader may see. Unscoped parts require `whole`. A module that fails fails the work order: it mustn't go
 * out with a part missing.
 */
export const workOrderParts = defineCollector<
	{ orderId: number; unitIds: readonly number[]; whole: boolean; runner: Runner },
	WorkOrderPart[]
>("orders.workOrderParts", { onError: "fail" });

/**
 * Core has saved an order. A module refreshes its own queries about it (e.g. what its card on the
 * order's page shows), so they come back with the save, like core's.
 */
export const committed = defineEvent<OrderChange>("orders.committed");

/** The order form, a decision, its Undo, and the two sides of deleting an order. */
export type OrderMutation = OrderInTransaction &
	(
		| { kind: "create"; status: OrderStatus; form: OrderFormParts }
		| {
				kind: "edit";
				before: { status: OrderStatus; customerId: number };
				status: OrderStatus;
				form: OrderFormParts;
		  }
		/**
		 * A move by its verb (`orderTransitions`): who made it and why, which the statuses alone don't
		 * say. Voiding an invoice (`uninvoice`) makes an order completed again without any work done.
		 */
		| {
				kind: "decision";
				verb: OrderVerb;
				before: { status: OrderStatus };
				status: OrderStatus;
		  }
		| { kind: "undo"; before: { status: OrderStatus }; status: OrderStatus }
		| { kind: "delete" }
		| { kind: "restore"; status: OrderStatus }
	);

/** A move between different statuses. Creation and row restoration are separate events. */
export function statusChange(change: OrderMutation) {
	if ("before" in change && change.before.status !== change.status)
		return { from: change.before.status, to: change.status };
}

export interface OrderHours {
	tx: Transaction;
	orderId: number;
	hours: number;
}
export const hoursChanged = defineSaveHook<OrderHours, Problem>("orders.hoursChanged");

/** The modules' parts of the order form, by module id, as validated by their schemas. */
export type OrderFormParts = FormPartsOutput<"orders.form">;

/**
 * A module saves its part of an order that core is changing (`OrderMutation`), in core's transaction,
 * e.g. the materials the order form submitted and the stock that follows the order's status; or
 * answers why it can't, and the change is refused (the transaction stores nothing of it).
 */
export const saving = defineSaveHook<OrderMutation, Problem>("orders.saving");

/**
 * Every module has saved its part of the change (`saving`), still in core's transaction: for what
 * reads the order as a whole, the other modules' parts too, e.g. what a partner gets of a finished
 * job. Which modules save first doesn't matter here. It may refuse the change as well.
 */
export const saved = defineSaveHook<OrderMutation, Problem>("orders.saved");

export interface OrderInTransaction {
	tx: Transaction;
	order: { id: number; number: string };
}

/**
 * Core made an order of the tenant's (`createOrders()`: the order form, a customer's report, a
 * module), in `tx`, with its units in and logged. The form's parts of it come after (`saving`).
 */
export const created = defineSaveHook<OrderInTransaction, Problem>("orders.created");

/**
 * Core is setting one of the tenant's orders' units (`setOrderUnits()`), in `tx`: when it's created
 * (by the order form or a module, through `createOrders()`) and when the order form saves it. The
 * units it gets are its units already (in their order) and the order as stored has its new type,
 * status and customer; the units it loses (`removed`) are still there, and go once every module has
 * let go of them (a module's rows that refer to them go with them). Units it keeps keep their rows.
 */
export interface OrderUnitsSaving {
	tx: Transaction;
	order: { id: number };
	/** The ids of the units it's about now, in their order. */
	equipmentIds: readonly number[];
	/** The ids of the units it's losing. */
	removed: readonly number[];
}

/**
 * A module saves its part of an order's units (`OrderUnitsSaving`) in core's transaction, e.g. a
 * checklist for each unit; or answers why a unit can't be taken off it, and the change is refused.
 * Its problems are about the order form's `equipmentIds`, unless they say otherwise.
 */
export const units = defineSaveHook<OrderUnitsSaving, Problem>("orders.units");

/**
 * Parts of the order form, after the order's own card: a module's inputs, named with the `fields` of
 * its part (under the form's `modules.<module id>`, typed and validated by its
 * `form-parts/orders.form.ts`), are submitted with the order and saved with it (`saving`, as
 * `form`). The components load what they offer through their module's remote functions. `order` is
 * the order being edited, none for a new one.
 */
export const form = defineFormSlot<{ order: { id: number } | undefined }>("orders.form");

/**
 * An order's points: cards in the columns of its page (`detail`), columns in the orders list
 * (`list.columns`, e.g. the tenant's own status), and bulk actions on the orders
 * list's selection after the list's own (`list.bulk`, e.g. invoicing's "Create invoice", whose
 * commands are made with `moduleRemote()`). The cards load their own data through their module's
 * remote functions, and render nothing when they have nothing to say.
 */
export const points = defineRecordPoints("orders", {
	detail: slotProps<{ number: string; id: number }>(),
	listColumns: true,
	bulk: bulkRows<OrderBulkRow>(),
});

/**
 * The one button for what an order needs next, at the top of its page (`<OrderProgress>`): e.g. the
 * schedule's to plan a new order, invoicing's to bill a completed one. Render nothing while the
 * order's step isn't your module's.
 */
export const next = defineSlot<{ number: string; id: number; status: OrderStatus }>("orders.next");

/** Only catalogue matches the engineer may pick. A failure must never log the search terms. */
export const draftParts = defineCollector<
	{ runner: Runner; words: string[]; limit: number },
	{ id: number; name: string; sku: string; unit: string; whole: boolean }[]
>("orders.draftParts", { onError: "fail" });

/** Only customer-facing fields. Saved material lines still need the engineer to confirm use. */
export type ServiceReportFact =
	| { kind: "material"; name: string; quantity: string }
	| { kind: "incomplete"; serial: string }
	| {
			kind: "checklist";
			serial: string;
			outcome: string;
			rejected: string[];
			advice: string | null;
	  };

export const serviceReportFacts = defineCollector<
	{ orderId: number; runner: Runner },
	ServiceReportFact[]
>("orders.serviceReportFacts", { onError: "fail" });

/** Private checklist labels and associations, available only for an already scoped work order. */
export interface PhotoPoint {
	id: number;
	unitId: number;
	text: string;
	photoIds: number[];
}
export const photoPoints = defineCollector<
	{ orderIds: readonly number[]; runner: Runner },
	{
		points: PhotoPoint[];
		link: (tx: Transaction, pointId: number, photoIds: number[]) => Promise<void>;
	}
>("orders.photoPoints", { onError: "fail" });

/** Today's rejected point, as recorded on the authorized source order and unit. */
export const followUpFinding = defineCollector<
	{ runner: Runner; orderId: number; unitId: number; pointId: number },
	{ text: string; remark: string | null; templateItemId: number | null } | undefined
>("orders.followUpFinding", { onError: "fail" });

/** Parts that could be brought on the next visit. No quantities or stock movements. */
export const followUpParts = defineCollector<
	{ runner: Runner; unitId: number; templateItemId?: number | null },
	{ id: number; sku: string; name: string }[]
>("orders.followUpParts", { onError: "skip" });
