import { isAppAddress, sendToApp } from "./apple.ts";
import { isBrowserAddress, type PushAddress, sendToBrowser } from "./browser.ts";
import type { PushMessage } from "./message.ts";

/** Whether the server may post messages to `endpoint`, which comes from a browser or an app. */
export const isPushEndpoint = (endpoint: string) =>
	isAppAddress(endpoint) || isBrowserAddress(endpoint);

/**
 * Sends `message` to a browser or an app. Answers `"gone"` when nobody is there any more (the app was
 * removed, the permission withdrawn), so the caller forgets it; throws when it couldn't be sent.
 */
export const sendPush = (address: PushAddress, message: PushMessage) =>
	isAppAddress(address.endpoint)
		? sendToApp(address.endpoint, message)
		: sendToBrowser(address, message);
