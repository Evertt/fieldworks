/**
 * How the work order check's verdicts show (`../server/work-check.ts`): "Akkoord" in the success
 * tone, "Let op" in the warning tone, "Afwijking" in the danger tone. On the order's card and the
 * assistant's list of recent work orders.
 */
import type { BadgeDisplay } from "#lib/i18n/labels.ts";
import { m } from "#lib/paraglide/messages.js";

/** Each verdict's label and tone, for `EnumBadge`; the label a getter, read in the current language. */
export const verdictDisplay = {
	ok: {
		tone: "success",
		get label() {
			return m.orders_check_verdict_ok();
		},
	},
	attention: {
		tone: "warning",
		get label() {
			return m.orders_check_verdict_attention();
		},
	},
	deviation: {
		tone: "danger",
		get label() {
			return m.orders_check_verdict_deviation();
		},
	},
} satisfies Record<string, BadgeDisplay & { readonly label: string }>;
