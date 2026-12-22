/**
 * The transport module's office functions: the planning and its load proposals, the AI order
 * intake, the warehouse's scans, and the overview's and dossiers' figures. Every office member may
 * use them; the services in `server/` hold the rules.
 */
import * as v from "valibot";

import { currentDay, getTimeZone, isDay } from "#lib/dates.ts";
import { recordId, wholeIn } from "#lib/schema.ts";

import { palletConditions, warehouseSteps } from "./model.ts";
import { command, query } from "./remote-functions.ts";
import { intakeCustomers, readOrderEmail } from "./server/intake.ts";
import { overviewOf, dossiersOf } from "./server/overview.ts";
import { approveProposal, createTrip, planningOf, proposalsFor } from "./server/trips.ts";
import { scan, warehouseState } from "./server/warehouse.ts";

/** A day as `YYYY-MM-DD`, or today. */
const dayInput = v.optional(v.nullable(v.string()));
const dayOf = (text: string | null | undefined) =>
	text && isDay(text) ? Temporal.PlainDate.from(text) : currentDay();

/** The planning of a day (today without one). */
export const getPlanning = query(dayInput, async (day) => planningOf(dayOf(day)));

/** The load proposals for a day's trips without a driver. */
export const getProposals = query(dayInput, async (day) => proposalsFor(dayOf(day)));

/** The planner approves one proposal: the driver and vehicle go on the trip, if the rules allow. */
export const approveTripProposal = command(
	v.object({ tripId: recordId(), driverId: recordId(), vehicleId: recordId() }),
	async (input) => {
		await approveProposal(input);
	},
);

/** The tenant's customers, for the intake's draft. */
export const getIntakeCustomers = query(async () => intakeCustomers());

/** Reads an order email into a draft (Claude, or the patterns without it). Makes nothing. */
export const readEmail = command(
	v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(8000)),
	(email) => readOrderEmail(email),
);

const clock = v.pipe(v.string(), v.regex(/^([01]\d|2[0-3]):[0-5]\d$/));
const optional = (max: number) =>
	v.pipe(
		v.nullable(v.string()),
		v.transform((value) => value?.trim() || null),
		v.nullable(v.pipe(v.string(), v.maxLength(max))),
	);

/** At `time` on `day`, in the user's time zone, as a moment. */
const at = (day: string, time: string) =>
	Temporal.PlainDate.from(day)
		.toZonedDateTime({ timeZone: getTimeZone(), plainTime: Temporal.PlainTime.from(time) })
		.toInstant();

/** Makes a trip of the draft the planner checked; answers its number and day. */
export const createTripFromDraft = command(
	v.object({
		customerId: recordId(),
		reference: optional(64),
		pallets: wholeIn({ min: 1, max: 99 }),
		condition: v.picklist(palletConditions),
		pickupName: v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(120)),
		pickupAddress: optional(200),
		pickupDate: v.pipe(
			v.string(),
			v.check((text: string) => isDay(text)),
		),
		pickupTime: clock,
		deliveryName: v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(120)),
		deliveryAddress: optional(200),
		deliveryDate: v.pipe(
			v.string(),
			v.check((text: string) => isDay(text)),
		),
		deliveryTime: clock,
		notes: optional(500),
		source: v.picklist(["email", "manual"]),
	}),
	async (input) =>
		createTrip({
			...input,
			pickupAt: at(input.pickupDate, input.pickupTime),
			deliveryAt: at(input.deliveryDate, input.deliveryTime),
		}),
);

/** The warehouse page's state. */
export const getWarehouse = query(async () => warehouseState());

/** One scan: a pallet's barcode at a step, with the dock or location it's going to. */
export const scanPallet = command(
	v.object({
		step: v.picklist(warehouseSteps),
		barcode: v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(64)),
		dock: v.optional(v.pipe(v.string(), v.maxLength(32))),
		location: v.optional(v.pipe(v.string(), v.maxLength(32))),
	}),
	async (input) => {
		await scan(input);
	},
);

/** The overview (dashboard) of today. */
export const getOverview = query(async () => overviewOf(currentDay()));

/** The dossiers of today's trips and the week's revenue per department. */
export const getDossiers = query(async () => dossiersOf(currentDay()));
