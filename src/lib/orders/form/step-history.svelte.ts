/**
 * The steps of a new order in the tab's history: each has an entry (SvelteKit's shallow routing, as a
 * dialog has), so the browser's back button or a swipe goes a step back, and leaves the form from the
 * first. Call it while the form's component initializes.
 */
import { goto } from "$app/navigation";
import { page } from "$app/state";

import { moveInTrail } from "./order-steps.ts";

export function stepHistory(form: {
	/** The furthest step someone may go to. */
	reachable: () => number;
	/** Whether the order is being sent or opened, and the step must stay. */
	busy: () => boolean;
}) {
	/** The steps this visit has a history entry of; the first is the page's own. */
	let trail = $derived(page.state.steps ?? [1]);
	const current = $derived(Math.min(trail.at(-1) ?? 1, form.reachable()));

	function enter(steps: number[], replace: boolean) {
		trail = steps;
		void goto("", { shallow: true, replace, state: { steps } });
	}

	return {
		/** The step shown, from 1. */
		get current() {
			return current;
		},
		show(to: number) {
			if (to === current || form.busy()) return;
			const move = moveInTrail(trail, to);
			if ("back" in move) history.go(-move.back);
			else enter(move.trail, move.replace);
		},
		/** Shows the step with a refused field, in place of the one that was sent. */
		correct(refused: number) {
			if (refused !== current) enter([...trail.filter((step) => step < refused), refused], true);
		},
	};
}
