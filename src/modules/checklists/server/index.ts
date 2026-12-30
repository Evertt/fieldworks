/**
 * The checklists module's contributions to core's orders (see `#lib/server/extensions.ts`): an
 * inspection or maintenance order's units get their checklists as the order gets them, and lose
 * them only while nothing's answered, and the drafts follow the order's type (`orders.units`); an
 * order isn't deleted once one is on record, nor completed while one is open (`orders.saving`). With the condition module
 * on, a unit's inspection status goes into its condition status (`condition.signals`), and a unit's template's
 * points are what its components can be checked by (`condition.checkpoints`), and it says whether a
 * point is the signed-in engineer's, before that module keeps its defect (`condition.fieldPoints`). With the parts shop
 * on, its products are linked to the templates' points (`parts-shop.checkpoints`). A checklist
 * completed with rejected points rings the office's bell (`notifications.rules`). Its units'
 * inspections are figures of customers' sites (`customers.siteSummary`). Its records' access
 * rules are `access.ts`'s (`access.rules`). A unit's timeline shows its checklists completed, with
 * their outcome (`equipment.timeline`, `timeline.ts`). A done order's rejected points are findings of
 * the work order check (`orders.findings`, `findings.ts`), and its completed checklists are on its work
 * order (`orders.workOrderParts`).
 */
import { accessRules } from "#lib/access/extensions.ts";
import { siteSummary } from "#lib/customers/extensions.ts";
import { timeline } from "#lib/equipment/extensions.ts";
import { notificationRules } from "#lib/notifications/extensions.ts";
import {
	findings,
	photoPoints,
	followUpFinding,
	saving,
	serviceReportFacts,
	units,
	workOrderParts,
} from "#lib/orders/extensions.ts";
import { contribute, defineServerModule } from "#lib/server/extensions.ts";
import { arrivalFinding } from "#lib/shells/engineer/extensions.ts";
import {
	checkpoints as componentCheckpoints,
	fieldPoints,
	unitSignals,
} from "#modules/condition/api/extensions.ts";
import { rejectedPoints } from "#modules/materials/api/extensions.ts";
import { checkpoints } from "#modules/parts-shop/api/extensions.ts";

import { checklistAccess } from "./access.ts";
import { saveOrderChecklists, saveUnitChecklists } from "./checklists.ts";
import { latestRejections } from "./field-checklists.ts";
import { findingForFollowUp, rejectedMaterialPoints, rejectedFieldPoint } from "./field-points.ts";
import { checklistFindings } from "./findings.ts";
import { inspectionSignal } from "./inspection-sql.ts";
import { checklistNotificationRules } from "./notifications.ts";
import { checklistPhotoPoints } from "./photo-points.ts";
import { shopCheckpoints, unitCheckpoints } from "./shop.ts";
import { checklistSiteSummary } from "./site-summary.ts";
import { checklistTimeline } from "./timeline.ts";
import { checklistReportFacts, checklistWorkOrderParts } from "./work-order-parts.ts";

export default defineServerModule("checklists", [
	contribute(arrivalFinding, latestRejections),
	contribute(photoPoints, checklistPhotoPoints),
	contribute(followUpFinding, findingForFollowUp),
	contribute(rejectedPoints, rejectedMaterialPoints),
	contribute(accessRules, () => checklistAccess),
	contribute(siteSummary, checklistSiteSummary),
	contribute(units, saveUnitChecklists),
	contribute(saving, saveOrderChecklists),
	contribute(unitSignals, inspectionSignal),
	contribute(checkpoints, shopCheckpoints),
	contribute(componentCheckpoints, unitCheckpoints),
	contribute(fieldPoints, rejectedFieldPoint),
	contribute(notificationRules, checklistNotificationRules),
	contribute(timeline, checklistTimeline),
	contribute(findings, checklistFindings),
	contribute(serviceReportFacts, checklistReportFacts),
	contribute(workOrderParts, checklistWorkOrderParts),
]);
