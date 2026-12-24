import type { BadgeDisplay } from "#lib/i18n/index.ts";

import { purchasingLabels } from "./labels.ts";
import type { PurchaseStatus } from "./model.ts";

const statusDetails: Record<PurchaseStatus, BadgeDisplay> = {
	draft: { tone: "neutral" },
	ordered: { tone: "info" },
	received: { tone: "success" },
	cancelled: { tone: "danger" },
};

export const purchaseStatusDisplay = purchasingLabels.withLabels("purchaseStatus", statusDetails);
