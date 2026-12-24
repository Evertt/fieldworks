import HandshakeIcon from "@lucide/svelte/icons/handshake";

import { defineModule } from "#lib/modules/define.ts";

import { partnerSubjects } from "./activity.ts";

export default defineModule({
	id: "partners",
	label: m.partnerships_title,
	description: m.partnerships_description,
	icon: HandshakeIcon,
	subjects: partnerSubjects,
});
