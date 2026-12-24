import WorkflowIcon from "@lucide/svelte/icons/workflow";

import { defineModule } from "#lib/modules/define.ts";

import { automationActions, automationSubjects } from "./activity.ts";

export default defineModule({
	id: "automations",
	label: m.automations_title,
	description: m.automations_description,
	icon: WorkflowIcon,
	subjects: automationSubjects,
	actions: automationActions,
});
