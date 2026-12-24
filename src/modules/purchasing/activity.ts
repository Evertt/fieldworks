/** How the activity log reads for the purchasing module's records (see `#lib/activity/subjects.ts`). */
import { resolve } from "$app/paths";
import ShoppingCartIcon from "@lucide/svelte/icons/shopping-cart";
import TruckIcon from "@lucide/svelte/icons/truck";

// Only types from `#lib/activity/subjects.ts`: it imports the modules, and so this file, in turn.
import type { Sentence, SubjectType } from "#lib/activity/index.ts";

import { purchasingLabels } from "./labels.ts";

export const purchasingActions = {
	purchase_ordered: m.purchasing_action_ordered,
	purchase_received: m.purchasing_action_received,
} satisfies Record<string, Sentence>;

export const purchasingSubjects = {
	purchase_order: {
		icon: ShoppingCartIcon,
		noun: m.purchasing_subject_order,
		href: ({ label }) => resolve("/(app)/(modules)/purchasing/[number]", { number: label }),
		fields: {
			status: {
				label: m.purchasing_status,
				format: (value) => purchasingLabels.labelOrValue("purchaseStatus", String(value)),
			},
			reference: { label: m.purchasing_reference },
			remarks: { label: m.purchasing_remarks },
		},
	},
	supplier: {
		icon: TruckIcon,
		noun: m.purchasing_supplier,
		href: () => resolve("/(app)/(modules)/purchasing/suppliers"),
		fields: {
			name: { label: m.purchasing_supplier_name },
			contactName: { label: m.purchasing_contact },
			email: { label: m.purchasing_email },
			phone: { label: m.purchasing_phone },
		},
	},
} satisfies Record<string, SubjectType>;
