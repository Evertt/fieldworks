/**
 * The Undo of a change's toast. A command that offers undo answers an `UndoOffer`
 * (`runOperation()` on the server); its toast then has an Undo button until the offer ends:
 *
 * ```ts
 * const sentAt = Date.now();
 * if (await ran(async () => (answer = await setStatus(…).updates(…)))) {
 * 	toastChange(m.orders_status_changed(…), answer.undo, { sentAt, updates: () => [getOrders(…)] });
 * }
 * ```
 *
 * A bulk action's result is `toastBulkResult()`. Both name what can't be undone (`final`), and why.
 *
 * Undo asks the server to put the change back, refreshing what `updates` names, and says what came
 * of it; there's no redo. An offer runs from when its request was sent (`sentAt`, see
 * `UndoOffer.runsFor`), whatever happens to its toast: closing that only hides it, and Ctrl/Cmd+Z
 * still undoes the newest one (`undoNewest()`, see `undo-shortcut.svelte`). It's used once. After a
 * reload the shell shows the offers that still run again (`showOpenOffers()`).
 *
 * The command is the office shell's (`src/routes/(app)/undo.remote.ts`), which its layout hands
 * over (`provideUndo()`): it refreshes the domains' records, which this folder doesn't name.
 * Without it, no toast offers Undo.
 */
import type { RemoteCommand, RemoteQueryUpdate } from "$app/server";
import type { Component } from "svelte";
import { toast } from "svelte-sonner";

import { subjectHref } from "#lib/activity/index.ts";
import { type Final, UNDO_SECONDS, type UndoOffer } from "#lib/activity/undo.ts";
import {
	type BulkResult,
	type BulkSummary,
	summarizeBulkResult,
} from "#lib/components/data-table/bulk-actions.ts";
import { ran } from "#lib/components/form/submitted.ts";
import { statusOf } from "#lib/errors/classify.ts";
import { formatNumber } from "#lib/i18n/index.ts";
import { m } from "#lib/paraglide/messages.js";
import type { SubjectLink } from "#lib/server/activity/index.ts";

import UndoButton from "./undo-button.svelte";
import UndoDetails from "./undo-details.svelte";
import UndoOpen from "./undo-open.svelte";

/** What an undo did, as a bulk action, and the link to the one deleted record it brought back. */
type UndoResult = BulkResult & { link?: SubjectLink };

/** The command that puts a change back by its token. */
type UndoCommand = RemoteCommand<{ token: string }, UndoResult>;

let undo: UndoCommand | undefined;

/** Hands the toasts the shell's undo command (see above). */
export function provideUndo(command: UndoCommand) {
	undo = command;
}

interface ChangeOptions {
	/** When the command that made the change was sent (`Date.now()`). */
	sentAt: number;
	/** The records whose change can't be undone, and why. */
	final?: BulkResult["final"];
	/**
	 * What an undo refreshes besides the records it put back, as the change did: made when Undo is
	 * pressed.
	 */
	updates?: () => RemoteQueryUpdate[];
}

/** A change that can still be undone. */
interface Running {
	token: string;
	records: number;
	/** When its offer ends, on this computer's clock (epoch ms). */
	until: number;
	updates?: () => RemoteQueryUpdate[];
	/** Whether its undo is under way. */
	busy: boolean;
	timer?: ReturnType<typeof setTimeout>;
	/** Shows its toast (again). */
	show: () => void;
}

/** The changes that can still be undone, the newest last. */
const running: Running[] = [];
/** Every token this document has offered, so none comes back after it was used. */
const offered = new Map<string, "offered" | "undone">();

/**
 * Keeps `offer` until it ends, once per token: the change's own answer and the shell's question for
 * open offers can both bring it, in either order. Nothing if it ended or was used already, or if
 * nothing can undo it.
 */
function start(
	offer: UndoOffer | undefined,
	{ sentAt, updates }: Pick<ChangeOptions, "sentAt" | "updates">,
): Running | undefined {
	if (!offer) return;
	const until = sentAt + offer.runsFor;
	const known = running.find((change) => change.token === offer.token);
	if (known) {
		// Neither can be later than the server's end, so the later one is the closer.
		known.until = Math.max(known.until, until);
		known.updates = updates ?? known.updates;
		running.sort((a, b) => a.until - b.until);
		return known;
	}
	if (!undo || until <= Date.now() || offered.has(offer.token)) return;
	const { token, records } = offer;
	const change: Running = { token, records, until, updates, busy: false, show: () => {} };
	offered.set(token, "offered");
	running.push(change);
	running.sort((a, b) => a.until - b.until);
	watch(change);
	return change;
}

/**
 * Ends `change` when its time is up: by the clock, not svelte-sonner's timer, which waits while the
 * pointer is on the toasts. Looks each second, as a timer stands still while the computer sleeps.
 */
function watch(change: Running) {
	const left = change.until - Date.now();
	if (left <= 0) end(change);
	else change.timer = setTimeout(() => watch(change), Math.min(left, 1000));
}

/** Takes `change` off those that can be undone, with its toast. */
function end(change: Running) {
	clearTimeout(change.timer);
	const i = running.indexOf(change);
	if (i !== -1) running.splice(i, 1);
	toast.dismiss(change.token);
}

/** Puts `change` back, once, and says how that went. */
async function undoChange(change: Running) {
	const command = undo;
	if (!command || change.busy || !running.includes(change)) return;
	if (Date.now() >= change.until) return end(change);
	change.busy = true;
	toast.dismiss(change.token);
	let result: UndoResult | undefined;
	let refused = false;
	await ran(async () => {
		try {
			result = await command({ token: change.token }).updates(...(change.updates?.() ?? []));
		} catch (error) {
			refused = (statusOf(error) ?? 500) < 500;
			throw error;
		}
	}, m.common_undo_failed());
	if (!result && !refused) {
		// It didn't get through (the network, a crash): it can be tried again while the offer runs.
		change.busy = false;
		if (running.includes(change)) change.show();
		return;
	}
	end(change);
	if (!result) return;
	if (result.done) offered.set(change.token, "undone");
	if (result.done && !result.skipped.length && !result.missing) {
		showUndone(result.link);
		return;
	}
	const label = change.records === 1 ? result.skipped[0]?.label : undefined;
	show(summarizeBulkResult(result, m.common_bulk_undone, label));
}

/** Says that a change was undone, with a link to the record that brought back, if any. */
function showUndone(link: SubjectLink | undefined) {
	const href = link?.target && subjectHref(link.type, link.target);
	if (!link || !href) {
		toast.success(m.common_undone());
		return;
	}
	const { label } = link;
	const action: Component = (anchor) =>
		UndoOpen(anchor, { href, label, onopen: () => toast.dismiss(id) });
	const id = toast.success(m.common_undone(), { action, duration: 12_000 });
}

/** Why a record's change can't be undone. */
const finalReasons: Record<Final, (inputs: { label: string }) => string> = {
	customer_told: m.common_undo_final_customer_told,
	more_changed: m.common_undo_final_more_changed,
};

/**
 * Shows the toast of a change that reads as `summary`, with Undo while its offer runs (`change`).
 * `done` is how many records changed, which the offer may not all cover.
 */
function show(
	summary: BulkSummary,
	change?: Running,
	{ final = [], done }: { final?: BulkResult["final"]; done?: number } = {},
) {
	const lines = [...summary.details];
	if (change) {
		const { records } = change;
		const changed = done ?? records + final.length;
		if (records < changed) {
			lines.push(
				m.common_undo_covers({ records: formatNumber(records), done: formatNumber(changed) }),
			);
		}
	}
	const reasons = final.map(({ label, reason }) => finalReasons[reason]({ label }));
	// svelte-sonner draws a component without props: these are the toast's own.
	const action: Component | undefined =
		change &&
		((anchor) =>
			UndoButton(anchor, {
				until: change.until,
				seconds: UNDO_SECONDS,
				onundo: () => void undoChange(change),
			}));
	let id: string | number | undefined = change?.token;
	function draw(open: boolean) {
		const details: Component = (anchor) =>
			UndoDetails(anchor, { lines, final: reasons, open, onopen: () => draw(true) });
		const described = lines.length > 0 || reasons.length > 0;
		id = toast[summary.tone](summary.title, {
			id,
			action,
			description: described ? details : undefined,
			// Until `end()`; without Undo, long enough to read the reasons.
			duration: change ? Number.POSITIVE_INFINITY : described ? 12_000 : undefined,
		});
	}
	if (change) change.show = () => draw(false);
	// While its undo is under way it has no toast: that says how it went.
	if (!change?.busy) draw(false);
}

/** Once Undo has superseded the change, only skips and final reasons still matter. */
function showExceptions({ skipped = [], missing = 0, final }: Partial<BulkResult>) {
	if (!skipped.length && !missing && !final?.length) return;
	const summary =
		skipped.length || missing
			? summarizeBulkResult({ done: 0, skipped, missing })
			: { title: m.common_undo_remaining(), details: [] };
	show({ ...summary, tone: "info" }, undefined, { final });
}

/** Toasts that a change went through (`message`), with Undo if it offers that (`offer`). */
export function toastChange(message: string, offer: UndoOffer | undefined, options: ChangeOptions) {
	const change = start(offer, options);
	if (offer && (change?.busy || offered.get(offer.token) === "undone"))
		return showExceptions(options);
	show({ tone: "success", title: message, details: [] }, change, options);
}

/**
 * Toasts what a bulk action did, e.g. "7 updated, 2 skipped" with the reasons, with Undo for those
 * it can. `done` and `label` are `summarizeBulkResult()`'s.
 */
export function toastBulkResult(
	result: BulkResult,
	{
		done,
		label,
		...options
	}: {
		done?: (inputs: { count: string }) => string;
		label?: string;
	} & Pick<ChangeOptions, "sentAt" | "updates">,
) {
	const change = start(result.undo, options);
	if (result.undo && (change?.busy || offered.get(result.undo.token) === "undone"))
		return showExceptions(result);
	show(summarizeBulkResult(result, done, label), change, {
		final: result.final,
		done: result.done,
	});
}

/**
 * Shows the user's changes that can still be undone (`offers`, newest first) for the time they have
 * left, after a reload, but those this document offered already. `sentAt` is when they were asked
 * for (`Date.now()`).
 */
export function showOpenOffers(offers: (UndoOffer & { label?: string })[], sentAt: number) {
	for (const { label, ...offer } of offers.toReversed()) {
		if (offered.has(offer.token)) continue;
		const change = start(offer, { sentAt });
		if (!change) continue;
		const title =
			label === undefined
				? m.common_undo_recent_records({ count: formatNumber(offer.records) })
				: m.common_undo_recent({ label });
		show({ tone: "info", title, details: [] }, change);
	}
}

/** Undoes the newest change that can still be undone; whether there was one. */
export function undoNewest(): boolean {
	const newest = running.findLast((change) => !change.busy && Date.now() < change.until);
	if (!newest) return false;
	void undoChange(newest);
	return true;
}
