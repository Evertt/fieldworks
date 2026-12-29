import type { RemoteQueryUpdate } from "$app/server";

import type { UndoOffer } from "#lib/activity/undo.ts";

/** A change that can still be undone. */
export interface Running {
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

/** Offers belong to one page, independent of which toasts are still visible. */
export function undoOffers(dismiss: (token: string) => void) {
	const running: Running[] = [];
	/** Every token this document has offered, so none comes back after it was used. */
	const offered = new Map<string, "offered" | "undone">();

	/**
	 * Keeps `offer` until it ends, once per token: the change's own answer and the shell's question for
	 * open offers can both bring it, in either order. Nothing if it ended or was used already.
	 */
	function start(
		offer: UndoOffer | undefined,
		{ sentAt, updates }: { sentAt: number; updates?: Running["updates"] },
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
		if (until <= Date.now() || offered.has(offer.token)) return;
		const { token, records } = offer;
		const change: Running = { token, records, until, updates, busy: false, show: () => {} };
		offered.set(token, "offered");
		running.push(change);
		running.sort((a, b) => a.until - b.until);
		watch(change);
		return change;
	}

	/**
	 * Ends `change` when its time is up: by the clock, independently of the toast's timer. Looks each second, as a timer stands still while the computer sleeps.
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
		dismiss(change.token);
	}

	return {
		start,
		seen: (token: string) => offered.has(token),
		undone: (token: string) => offered.get(token) === "undone",
		newest: () => running.findLast((change) => !change.busy && Date.now() < change.until),
		begin(change: Running) {
			if (change.busy || !running.includes(change)) return false;
			if (Date.now() >= change.until) {
				end(change);
				return false;
			}
			change.busy = true;
			dismiss(change.token);
			return true;
		},
		retry(change: Running) {
			if (!running.includes(change)) return;
			if (Date.now() >= change.until) return end(change);
			change.busy = false;
			change.show();
		},
		finish(change: Running, undone: boolean) {
			end(change);
			if (undone) offered.set(change.token, "undone");
		},
	};
}
