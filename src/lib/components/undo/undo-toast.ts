/**
 * The Undo of a change's toast. A command that offers undo answers an `UndoOffer`
 * (`runOperation()` on the server); its toast then has an Undo button until the offer ends:
 *
 * ```ts
 * if (await ran(async () => (ran = await setStatus(…).updates(…)))) {
 * 	toastChange(m.orders_status_changed(…), ran.undo, { updates: () => [getOrders(…)] });
 * }
 * ```
 *
 * A bulk action's result is `toastBulkResult()`. Both name what can't be undone (`final`), and why.
 *
 * Undo asks the server to put the change back, refreshing what `updates` names, and says what came
 * of it; there's no redo. An offer runs by the server's clock, whatever happens to its toast:
 * closing that only hides it, and Ctrl/Cmd+Z still undoes the newest one (`undoNewest()`, see
 * `undo-shortcut.svelte`). It's used once. After a reload the shell shows the offers that still run
 * again (`showOpenOffers()`).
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
const offered = new Set<string>();
/** How far the server's clock is ahead of this computer's (ms), as `showOpenOffers()` measured. */
let ahead = 0;

/** Keeps `offer` until it ends; nothing if that's now, or if nothing can undo it. */
function start(offer: UndoOffer, updates: ChangeOptions["updates"]): Running | undefined {
	const until = Math.min(
		Temporal.Instant.from(offer.expiresAt).epochMilliseconds - ahead,
		Date.now() + UNDO_SECONDS * 1000,
	);
	if (!undo || until <= Date.now()) return;
	const { token, records } = offer;
	const change: Running = { token, records, until, updates, busy: false, show: () => {} };
	offered.add(token);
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
 * Shows the toast of a change that reads as `summary`, with Undo while its offer runs. `done` is how
 * many records changed, which the offer may not all cover.
 */
function show(
	summary: BulkSummary,
	offer?: UndoOffer,
	{ final = [], updates, done }: ChangeOptions & { done?: number } = {},
) {
	const change = offer && start(offer, updates);
	const lines = [...summary.details];
	const changed = done ?? (offer?.records ?? 0) + final.length;
	if (change && change.records < changed) {
		lines.push(
			m.common_undo_covers({
				records: formatNumber(change.records),
				done: formatNumber(changed),
			}),
		);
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
	draw(false);
}

/** Toasts that a change went through (`message`), with Undo if it offers that (`offer`). */
export function toastChange(
	message: string,
	offer: UndoOffer | undefined,
	options?: ChangeOptions,
) {
	show({ tone: "success", title: message, details: [] }, offer, options);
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
		updates,
	}: {
		done?: (inputs: { count: string }) => string;
		label?: string;
		updates?: ChangeOptions["updates"];
	} = {},
) {
	show(summarizeBulkResult(result, done, label), result.undo, {
		final: result.final,
		updates,
		done: result.done,
	});
}

/**
 * Shows the user's changes that can still be undone (`offers`, newest first) for the time they have
 * left, after a reload, but those this document offered already. `now` is the server's clock, which
 * every offer goes by from here on.
 */
export function showOpenOffers({
	offers,
	now,
}: {
	offers: (UndoOffer & { label?: string })[];
	now: number;
}) {
	ahead = now - Date.now();
	for (const { label, ...offer } of offers.toReversed()) {
		if (offered.has(offer.token)) continue;
		const title =
			label === undefined
				? m.common_undo_recent_records({ count: formatNumber(offer.records) })
				: m.common_undo_recent({ label });
		show({ tone: "info", title, details: [] }, offer);
	}
}

/** Undoes the newest change that can still be undone; whether there was one. */
export function undoNewest(): boolean {
	const newest = running.findLast((change) => !change.busy && Date.now() < change.until);
	if (!newest) return false;
	void undoChange(newest);
	return true;
}
