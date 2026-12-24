import type { BadgeDisplay } from "#lib/i18n/index.ts";

import { automationLabels } from "./labels.ts";
import type { RunState } from "./model.ts";

const runStateDetails: Record<RunState, BadgeDisplay> = {
	queued: { tone: "info" },
	done: { tone: "success" },
	failed: { tone: "danger" },
	stale: { tone: "warning" },
};

/** How far an automation got for an order: its translated `label` and badge tone. */
export const runStateDisplay = automationLabels.withLabels("runState", runStateDetails);
