import FileCheckIcon from "@lucide/svelte/icons/file-check";

import { defineModule } from "#lib/modules/define.ts";

import { contractSubjects } from "./activity.ts";

export default defineModule({
	id: "contracts",
	label: m.contracts_module_name,
	description: m.contracts_module_description,
	icon: FileCheckIcon,
	create: { label: m.contracts_new },
	subjects: contractSubjects,
	// Materials only for the seed: the call-outs it makes get material lines.
	enhances: ["invoices", "materials"],
});
