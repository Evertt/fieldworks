/**
 * Push messages in this browser: whether it can have them, and turning them on and off
 * (`push-card.svelte`). The server keeps the subscription (`push.remote.ts`), the service worker shows
 * the messages (`src/service-worker/index.ts`).
 */
import { getPushSettings, subscribeToPush, unsubscribeFromPush } from "./push.remote.ts";

/**
 * - `install`: an iPhone or iPad has them only for a site on its Home Screen, opened from there.
 * - `blocked`: the user refused them, which only the browser's own settings undo.
 */
export type PushState = "unsupported" | "install" | "blocked" | "off" | "on";

/** Who turned them on in this browser: only for them are they renewed. */
const turnedOnBy = "fieldworks:push-user";

const supported = () =>
	"serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** This browser's subscription, if it has one. */
async function subscription() {
	const registration = await navigator.serviceWorker.getRegistration();
	return (await registration?.pushManager.getSubscription()) ?? null;
}

export async function pushState(userId: string): Promise<PushState> {
	// Only Safari on an iPhone or iPad has `standalone`.
	const { standalone } = navigator as { standalone?: boolean };
	if (standalone === false) return "install";
	if (!supported()) return "unsupported";
	if (Notification.permission === "denied") return "blocked";
	const isOn =
		Notification.permission === "granted" &&
		localStorage.getItem(turnedOnBy) === userId &&
		(await subscription());
	return isOn ? "on" : "off";
}

/** Subscribes this browser with the server's key, and tells the server. */
async function register(publicKey: string) {
	const registration = await navigator.serviceWorker.ready;
	const options = { userVisibleOnly: true, applicationServerKey: publicKey };
	const made = await registration.pushManager.subscribe(options).catch(async () => {
		// One made with another key is in the way.
		await (await registration.pushManager.getSubscription())?.unsubscribe();
		return registration.pushManager.subscribe(options);
	});
	const { endpoint, keys } = made.toJSON();
	await subscribeToPush({
		endpoint: endpoint!,
		keys: { p256dh: keys!.p256dh, auth: keys!.auth },
	});
}

/**
 * Asks for the browser's permission and turns them on. Call it right from the tap: Safari asks for
 * nothing otherwise.
 */
export async function turnOnPush({ publicKey, userId }: { publicKey: string; userId: string }) {
	if ((await Notification.requestPermission()) !== "granted") return;
	await register(publicKey);
	localStorage.setItem(turnedOnBy, userId);
}

export async function turnOffPush() {
	localStorage.removeItem(turnedOnBy);
	const current = await subscription();
	if (!current) return;
	await unsubscribeFromPush(current.endpoint);
	await current.unsubscribe();
}

/** The address of this browser's subscription. */
export const pushEndpoint = async () => (await subscription())?.endpoint;

/**
 * On each visit, for a browser where someone turned them on: subscribes it again for them, since
 * their last session took the subscription with it and a browser may change its address, and ends it
 * while someone else is signed in there.
 */
export async function keepPush() {
	if (!localStorage.getItem(turnedOnBy) || !supported()) return;
	// (Refused while signed out: then there's nothing to keep.)
	const settings = await getPushSettings().then(
		(found) => found,
		() => null,
	);
	if (!settings) return;
	if (settings.userId !== localStorage.getItem(turnedOnBy)) {
		await (await subscription())?.unsubscribe();
	} else if (settings.publicKey && Notification.permission === "granted") {
		await register(settings.publicKey).catch(() => {});
	}
}
