import type { UndoableDeletion } from "#lib/activity/undo.ts";
import { formPartKey } from "#lib/extensions/form-part-key.ts";
import { type FormSlotId, formPartsShown, partsOfModulesOff } from "#lib/extensions/form-parts.ts";
import { modules } from "#lib/modules/manifests.ts";

import { outdated } from "./activity/version.ts";
import { currentTenant, enabledModules } from "./auth/session.ts";
import type { Transaction } from "./db/index.ts";
import { Refused } from "./refused.ts";
import type { Ran } from "./undo/run.ts";

/**
 * Refuses a form that submitted a part of a module the tenant doesn't have (`parts`, the form's
 * `modules` field, see `#lib/extensions/form-parts.ts`): only a page loaded before the module was
 * switched off, or a tampered submission, sends one. Call it in the form's handler before saving.
 */
export function refuseOffParts(parts: Readonly<Record<string, unknown>>) {
	const off = partsOfModulesOff(parts, currentTenant().modules);
	if (!off.length) return;
	const label = (key: string) =>
		modules.find((module) => formPartKey(module.id) === key)?.label ?? key;
	throw new Refused(...off.map((id) => m.common_error_module_off({ module: label(id) })));
}

/**
 * Refuses an edit form that showed other modules' parts (`shown`, their keys) than the tenant has
 * now, as the record's version does (`refuseIfChanged()`): a module was switched on or off while it
 * was open. A form without a part reads as a part left empty, so saving it would empty an order's
 * lines when materials was switched on since.
 *
 * Asks what's on in the save's transaction, and that the request (`currentTenant()`) had the same:
 * the modules' hooks that save the parts are picked by the request's.
 */
export async function refuseOtherParts(tx: Transaction, id: FormSlotId, shown: readonly string[]) {
	const { organizationId, modules: requested } = currentTenant();
	const same = (enabled: readonly string[]) => {
		const parts = formPartsShown(id, enabled);
		return parts.length === shown.length && parts.every((key) => shown.includes(key));
	};
	if (same(requested) && same(await enabledModules(tx, organizationId))) return;
	throw outdated(m.common_save_modules_changed());
}

/**
 * A delete form's answer after a removal that had to be undoable (`required`, so it has an offer):
 * `DeleteDialog` goes to `location` and offers Undo there.
 */
export function deletedTo(location: string, { undo }: Ran): UndoableDeletion {
	if (!undo) throw new Error("Deleted without `required`: there's no offer to undo it");
	return { location, undo };
}
