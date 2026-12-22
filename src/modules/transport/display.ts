/** How the transport module shows its states as badges. */
import type { BadgeDisplay } from "#lib/i18n/index.ts";

import { transportLabels } from "./labels.ts";
import type { Execution, PalletStatus, ScanOutcome, TripStatus } from "./model.ts";

export const tripStatusDisplay = transportLabels.withLabels("tripStatus", {
	planned: { tone: "info" },
	on_the_way: { tone: "success" },
	delayed: { tone: "warning" },
	done: { tone: "neutral" },
} satisfies Record<TripStatus, BadgeDisplay>);

export const executionDisplay = transportLabels.withLabels("execution", {
	own: { tone: "neutral" },
	charter: { tone: "warning" },
} satisfies Record<Execution, BadgeDisplay>);

export const palletStatusDisplay = transportLabels.withLabels("palletStatus", {
	announced: { tone: "info" },
	received: { tone: "warning" },
	stored: { tone: "neutral" },
	picked: { tone: "success" },
} satisfies Record<PalletStatus, BadgeDisplay>);

export const scanOutcomeDisplay = transportLabels.withLabels("scanOutcome", {
	ok: { tone: "success" },
	refused: { tone: "danger" },
} satisfies Record<ScanOutcome, BadgeDisplay>);
