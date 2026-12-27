import { createContext } from "svelte";

import { handoverKey as key } from "../handover-lock.ts";
import type { completeVisit, prepareVisit } from "./my/portal.remote.ts";

export type Review = Awaited<ReturnType<typeof prepareVisit>>;
export type VisitRequest = Parameters<typeof prepareVisit>[0];
export type Confirmation = Parameters<typeof completeVisit>[0];

/** Owned by the shell. Completing or losing access to an order can destroy
 * its editor during handover. Never uncover the app as a side effect of that. */
export type Transfer = (
	| { kind: "completion"; review: Review; input: VisitRequest; engineerSignature: string }
	| {
			kind: "correction";
			review: Pick<Review, "document" | "revision">;
			number: string;
			token: string;
	  }
) & {
	operation: string;
	contact: string;
	owner: string;
	code: string;
	returned: (complete: boolean) => void;
};

const [current, provide] = createContext<ReturnType<typeof state>>();
function state() {
	let active = $state.raw<Transfer>();
	let interrupted = $state(false);
	return {
		get active() {
			return active;
		},
		get interrupted() {
			return interrupted;
		},
		get locked() {
			return !!active || interrupted;
		},
		open(transfer: Transfer) {
			// A tab reload can only fall back to signing out. The code, marks and
			// customer details never enter storage.
			sessionStorage.setItem(key, "1");
			active = transfer;
		},
		restore() {
			if (active) return;
			try {
				interrupted = sessionStorage.getItem(key) === "1";
			} catch {
				// Storage-disabled browsers cannot open a handover in this tab.
			}
		},
		finish() {
			sessionStorage.removeItem(key);
			active = undefined;
			interrupted = false;
		},
	};
}
export function provideHandover() {
	const service = state();
	provide(service);
	return service;
}
export const currentHandover = current;
