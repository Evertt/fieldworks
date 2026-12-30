/** Push messages in the installed iPhone app, which iOS shows (`src-tauri/src/notifications.rs`). */
import { invoke } from "@tauri-apps/api/core";

import type { PushDevice } from "./push-device.ts";

type Permission = Awaited<ReturnType<PushDevice["permission"]>>;

const address = () => invoke<string>("push_address");

export const appPush: PushDevice = {
	permission: () => invoke<Permission>("notification_permission"),
	ask: () => invoke<boolean>("ask_for_notifications"),
	served: ({ apps }) => !!apps,
	address,
	subscribe: async () => ({ endpoint: await address() }),
	// The phone keeps its address; the server, which forgets it, is all that sends to it.
	unsubscribe: async () => {},
};
