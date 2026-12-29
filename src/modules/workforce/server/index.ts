import { and } from "drizzle-orm";

import { accessRules } from "#lib/access/extensions.ts";
import { absences } from "#lib/engineers/extensions.ts";
import { notificationRules } from "#lib/notifications/extensions.ts";
import { companyLeg } from "#lib/orders/extensions.ts";
import { rows } from "#lib/server/access/rules.ts";
import { engineersOwn } from "#lib/server/auth/index.ts";
import { contribute, defineServerModule } from "#lib/server/extensions.ts";
import { entryAbout } from "#lib/server/notifications/rules.ts";

import { recordCompanyLeg, moveCompanyLeg, checkUnlinked } from "./journeys.ts";
import { planning } from "./read.ts";
import {
	workforceAbsence as away,
	workforceContract as contract,
	workforceTime as time,
	workforceJourney as journey,
	workforceOption as option,
} from "./schema.ts";
const ownJourney = () => engineersOwn(journey.engineerId);
const ownTime = () => engineersOwn(time.engineerId);
const ownLeave = () => engineersOwn(away.engineerId);
export default defineServerModule("workforce", [
	contribute(absences, planning),
	contribute(companyLeg, () => ({ record: recordCompanyLeg, move: moveCompanyLeg, checkUnlinked })),
	contribute(accessRules, () => ({
		workforce_option: rows(
			option,
			option.id,
			{ office: true, engineer: true },
			{ change: "manager" },
		),
		workforce_contract: rows(
			contract,
			contract.id,
			{ office: true, engineer: () => engineersOwn(contract.engineerId) },
			{ change: "manager" },
		),
		workforce_time: rows(
			time,
			time.id,
			{ office: true, engineer: ownTime },
			{ change: { office: "manager", engineer: ownTime } },
		),
		workforce_journey: rows(
			journey,
			journey.id,
			{ office: true, engineer: ownJourney },
			{ change: { engineer: ownJourney } },
		),
		workforce_absence: rows(
			away,
			away.id,
			// Why someone is away is between them and the managers. A planner reads only that they are
			// (`planning()`), on every page and in the log and the bell.
			{ office: "manager", engineer: ownLeave },
			{ change: { office: "manager", engineer: ownLeave } },
		),
	})),
	contribute(notificationRules, () => [
		{
			id: "workforce.requests",
			audience: "office",
			category: "reports",
			where: () => entryAbout("workforce_absence", ["created", "cancelled", "completed"]),
		},
		{
			id: "workforce.decisions",
			audience: "engineer",
			category: "planned",
			where: ({ engineer }) =>
				and(
					entryAbout("workforce_absence", ["accepted", "rejected", "updated"]),
					engineer!.ownPart,
				)!,
		},
	]),
]);
