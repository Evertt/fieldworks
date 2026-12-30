/** How the activity log reads for the materials module's records (see `#lib/activity/subjects.ts`). */
import { resolve } from "$app/paths";
import PackageIcon from "@lucide/svelte/icons/package";

// Only types from `#lib/activity/subjects.ts`: it imports the modules, and so this file, in turn.
import type { Sentence, SubjectType } from "#lib/activity/index.ts";
import { formatCents, formatNumber, formatOnOff } from "#lib/i18n/index.ts";

import { materialLabels } from "./labels.ts";

const unit = (value: unknown) => materialLabels.labelOrValue("materialUnit", String(value));

/** What the user did to a material's stock, as a sentence per verb (see `actionVerbs`). */
export const materialActions = {
	stock_received: m.materials_activity_action_stock_received,
	stock_adjusted: m.materials_activity_action_stock_adjusted,
	stock_moved: m.materials_activity_action_stock_moved,
} satisfies Record<string, Sentence>;

export const materialSubjects = {
	material: {
		restorable: true,
		icon: PackageIcon,
		noun: m.materials_activity_subject,
		href: ({ label }) => resolve("/(app)/(modules)/materials/[sku]", { sku: label }),
		fields: {
			sku: { label: m.materials_activity_field_sku },
			supplierCode: { label: m.materials_supplier_code },
			unit: { label: m.materials_activity_field_unit, format: unit },
			unitPrice: {
				label: m.materials_activity_field_unit_price,
				format: (value) => formatCents(Number(value)),
			},
			stock: {
				label: m.materials_activity_field_stock,
				format: (value) => formatNumber(Number(value)),
			},
		},
	},
	/** A place that keeps stock besides the warehouse. */
	stock_location: {
		noun: m.materials_activity_subject_place,
		href: () => resolve("/(app)/(modules)/materials/settings"),
		managersPage: true,
		fields: {
			name: { label: m.materials_place_name },
			active: { label: m.materials_place_active, format: formatOnOff },
		},
	},
	/** An order's materials, told apart by material: the subject's id is the material's. */
	order_line: {
		noun: m.materials_activity_subject_order_line,
		fields: {
			quantity: {
				label: m.materials_activity_field_quantity,
				format: (value) => formatNumber(Number(value)),
			},
			// Lines split, joined or put in another order: `recordOrderLines()`.
			lines: {
				label: m.materials_activity_field_lines,
				format: (value) => {
					const { material, quantity, unitPrice } = value as {
						material: string;
						quantity: number;
						/** Only where the order has the material at different prices. */
						unitPrice?: number;
					};
					const line = `${material} × ${formatNumber(quantity)}`;
					return unitPrice === undefined ? line : `${line} · ${formatCents(unitPrice)}`;
				},
			},
		},
	},
	/** A part on an order that isn't in the catalogue, by its name. */
	loose_part: {
		noun: m.materials_activity_subject_loose_part,
		onParentPage: true,
		besidesForm: true,
		fields: {
			name: { label: m.materials_loose_name },
			quantity: {
				label: m.materials_activity_field_quantity,
				format: (value) => formatNumber(Number(value)),
			},
			unit: { label: m.materials_activity_field_unit, format: unit },
			unitPrice: {
				label: m.materials_activity_field_unit_price,
				format: (value) => formatCents(Number(value)),
			},
		},
	},
} satisfies Record<string, SubjectType>;
