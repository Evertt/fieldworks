import HandshakeIcon from "@lucide/svelte/icons/handshake";

import type { SubjectType } from "#lib/activity/index.ts";
import { defineModule } from "#lib/modules/define.ts";

export default defineModule({
	id: "partners",
	label: m.partnerships_title,
	description: m.partnerships_description,
	icon: HandshakeIcon,
	subjects: { partnership: { noun: m.partnerships_company, fields: {} } } satisfies Record<
		string,
		SubjectType
	>,
});
