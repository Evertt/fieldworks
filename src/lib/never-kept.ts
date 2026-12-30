/**
 * The answers to remote queries that no device keeps: the service worker's cache
 * (`src/service-worker/index.ts`) and the mobile app's (`src/mobile/offline.ts`) both leave them out,
 * besides those only one of them does.
 */

import { isDownloadPageSize } from "./list-download.ts";

const names = new Set([
	/** Offers are only good for the moment they're asked for. */
	"getOpenOffers",
	/** Stock and failed checks may have changed since the picker last opened. */
	"getSuggestedMaterials",
	/** A changed assignment or depot must not be used on a later trip. */
	"getMyJourney",
	/** One answer for each few letters typed would pile up. */
	"findRecords",
	/** Where engineers last were: they're told it's gone after a day, and when they stop. */
	"getPositions",
]);

/** Decode SvelteKit's query payload (devalue's text in URL-safe base64). */
function isSheetPage(payload: string) {
	try {
		const values = JSON.parse(atob(payload.replaceAll("-", "+").replaceAll("_", "/"))) as unknown[];
		// A list of values that refer to each other by index, the query itself first.
		const at = (values[0] as { pageSize?: number }).pageSize;
		return at !== undefined && isDownloadPageSize(values[at]);
	} catch {
		return false;
	}
}

/** Whether the answer to the remote query at `url` (or path) is never kept. */
export function isNeverKept(url: string) {
	const [path, search] = url.split("?");
	const name = /^(?:https?:\/\/[^/]+)?\/_app\/remote\/[^/]+\/(\w+)/.exec(path)?.[1];
	if (name && names.has(name)) return true;
	const payload = new URLSearchParams(search).get("payload");
	return payload !== null && isSheetPage(payload);
}
