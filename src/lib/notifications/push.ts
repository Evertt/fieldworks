/**
 * Push messages on this device: whether it can have them, and turning them on and off
 * (`push-card.svelte`). The server keeps where to send them (`push.remote.ts`).
 */
import { appPush } from "./push-app.ts";
import { browserPush } from "./push-browser.ts";
import type { PushDevice, PushSettings } from "./push-device.ts";
import { getPushSettings, subscribeToPush, unsubscribeFromPush } from "./push.remote.ts";

export const device: PushDevice = __MOBILE_BACKEND__ ? appPush : browserPush;

export type PushState = "unsupported" | "install" | "blocked" | "off" | "on";

/** Who turned them on on this device: only for them are they renewed. */
const turnedOnBy = "fieldworks:push-user";

export async function pushState(userId: string): Promise<PushState> {
	const permission = await device.permission();
	if (permission === "undecided") return "off";
	if (permission !== "allowed") return permission;
	if (localStorage.getItem(turnedOnBy) !== userId) return "off";
	return (await device.address().catch(() => undefined)) ? "on" : "off";
}

/**
 * Asks for permission and turns them on. Call it right from the tap: Safari asks for nothing
 * otherwise.
 */
export async function turnOnPush(settings: PushSettings) {
	if (!(await device.ask())) return;
	await subscribeToPush(await device.subscribe(settings));
	localStorage.setItem(turnedOnBy, settings.userId);
}

export async function turnOffPush() {
	const address = await device.address();
	if (address) await unsubscribeFromPush(address);
	localStorage.removeItem(turnedOnBy);
	await device.unsubscribe();
}

/**
 * On each visit and after signing in, on a device where someone turned them on: subscribes it again
 * for them, since their last session took the subscription with it and its address may change, and
 * ends it while someone else is signed in there.
 */
export async function keepPush() {
	if (!localStorage.getItem(turnedOnBy)) return;
	// (Refused while signed out: then there's nothing to keep.)
	const settings = await getPushSettings().then(
		(found) => found,
		() => null,
	);
	if (!settings) return;
	if (settings.userId !== localStorage.getItem(turnedOnBy)) {
		await device.unsubscribe();
	} else if (device.served(settings) && (await device.permission()) === "allowed") {
		await device
			.subscribe(settings)
			.then(subscribeToPush)
			.catch(() => {});
	}
}
