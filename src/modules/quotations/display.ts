import type { states } from "./model.ts";

/** What a version's state is called, with `expired` for one sent whose last day has passed. */
export const stateNames = {
	draft: m.quotations_draft,
	sent: m.quotations_sent,
	expired: m.quotations_expired,
	accepted: m.quotations_accepted,
	rejected: m.quotations_rejected,
	replaced: m.quotations_replaced,
} satisfies Record<(typeof states)[number] | "expired", () => string>;
