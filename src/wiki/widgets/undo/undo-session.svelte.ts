import { label } from "#lib/i18n/index.ts";
import type { ManualOrderStatus } from "#lib/models.ts";
import { m } from "#lib/paraglide/messages.js";

import {
	giveStatus,
	type Playground,
	playgroundOrder,
	startPlayground,
	undoChange,
	type Who,
} from "./undo-playground.ts";

/** A change of yours that can still be undone: its entry, and when that ends (epoch ms). */
interface Offer {
	entry: number;
	until: number;
}

/** A toast in the playground: a change's, with Undo while its `offer` runs, or an undo's. */
interface Toast {
	key: number;
	tone: "success" | "error";
	text: string;
	/** Why there's no Undo. */
	detail?: string;
	offer?: Offer;
}

/** Each playground has its own order, pending offers and timers. */
export function undoSession(seconds: () => number) {
	let order = $state.raw(startPlayground());
	/** The newest last. */
	let offers = $state.raw<Offer[]>([]);
	let toasts = $state.raw<Toast[]>([]);
	let chosen = $state<ManualOrderStatus | "">("");
	let nextKey = 0;
	const timers: ReturnType<typeof setTimeout>[] = [];

	function dispose() {
		timers.forEach(clearTimeout);
		timers.length = 0;
	}

	function later(run: () => void, ms: number) {
		timers.push(setTimeout(run, ms));
	}

	function show(toast: Omit<Toast, "key">) {
		const key = nextKey++;
		toasts = [...toasts, { ...toast, key }];
		if (!toast.offer) later(() => close(key), toast.detail ? 12_000 : 6000);
	}

	const close = (key: number) => (toasts = toasts.filter((toast) => toast.key !== key));

	/** Ends `offer`, with its toast. */
	function end(offer: Offer) {
		offers = offers.filter((each) => each !== offer);
		toasts = toasts.filter((toast) => toast.offer !== offer);
	}

	/** Puts the order in `state`; a chosen status it now has can't be given any more. */
	function move(state: Playground) {
		order = state;
		if (chosen === state.status) chosen = "";
	}

	function change(who: Who, to: ManualOrderStatus) {
		// As the server: the status it has already is no change.
		if (to === order.status) return;
		const { state, entry, final } = giveStatus(order, who, to);
		move(state);
		// A colleague's change is theirs: the toast is on their screen.
		if (who !== "you") return;
		const text = m.orders_status_changed({
			number: playgroundOrder,
			status: label("orderStatus", to).toLowerCase(),
		});
		if (final) {
			show({
				tone: "success",
				text,
				detail: m.common_undo_final_customer_told({ label: playgroundOrder }),
			});
			return;
		}
		const offer = { entry: entry.id, until: Date.now() + seconds() * 1000 };
		offers = [...offers, offer];
		later(() => end(offer), seconds() * 1000);
		show({ tone: "success", text, offer });
	}

	/** Undoes `offer`, unless its time is up: by the clock, as a timer stands still in a sleep. */
	function undo(offer: Offer) {
		end(offer);
		if (Date.now() >= offer.until) return;
		const answer = undoChange(order, offer.entry);
		if ("refused" in answer) {
			show({ tone: "error", text: answer.refused });
			return;
		}
		move(answer.state);
		show({ tone: "success", text: m.common_undone() });
	}

	/** For Ctrl/Cmd+Z: undoes your newest change that can still be undone; whether there was one. */
	function undoNewest() {
		const newest = offers.findLast((offer) => Date.now() < offer.until);
		if (newest) undo(newest);
		return !!newest;
	}

	function startOver(reported = order.reported) {
		dispose();
		order = startPlayground(reported);
		chosen = "";
		offers = [];
		toasts = [];
	}

	return {
		get order() {
			return order;
		},
		get toasts() {
			return toasts;
		},
		get chosen() {
			return chosen;
		},
		set chosen(status: ManualOrderStatus | "") {
			chosen = status;
		},
		change,
		close,
		undo,
		undoNewest,
		startOver,
		dispose,
	};
}
