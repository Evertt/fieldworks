/** Push messages in this browser, which the service worker shows (`src/service-worker/index.ts`). */
import type { PushDevice } from "./push-device.ts";

const supported = () =>
	"serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** This browser's subscription, if it has one. */
async function subscription() {
	const registration = await navigator.serviceWorker.getRegistration();
	return (await registration?.pushManager.getSubscription()) ?? null;
}

export const browserPush: PushDevice = {
	async permission() {
		// Only Safari on an iPhone or iPad has `standalone`.
		const { standalone } = navigator as { standalone?: boolean };
		if (standalone === false) return "install";
		if (!supported()) return "unsupported";
		if (Notification.permission === "denied") return "blocked";
		return Notification.permission === "granted" ? "allowed" : "undecided";
	},

	ask: async () => (await Notification.requestPermission()) === "granted",

	served: ({ publicKey }) => !!publicKey,

	address: async () => (await subscription())?.endpoint,

	async subscribe({ publicKey }) {
		const registration = await navigator.serviceWorker.ready;
		const options = { userVisibleOnly: true, applicationServerKey: publicKey };
		const made = await registration.pushManager.subscribe(options).catch(async () => {
			// One made with another key is in the way.
			await (await registration.pushManager.getSubscription())?.unsubscribe();
			return registration.pushManager.subscribe(options);
		});
		const { endpoint, keys } = made.toJSON();
		return { endpoint: endpoint!, keys: { p256dh: keys!.p256dh, auth: keys!.auth } };
	},

	async unsubscribe() {
		await (await subscription())?.unsubscribe();
	},
};
