/**
 * The answers to remote queries that no device keeps: the service worker's cache
 * (`src/service-worker/index.ts`) and the mobile app's (`src/mobile/offline.ts`) both leave them out,
 * besides those only one of them does.
 */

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

/**
 * How many rows a page of all a list's rows has, when it's downloaded as a spreadsheet: more than a
 * page of any table, so it's also how such a query is told apart.
 */
export const SHEET_PAGE = 500;

/** Whether a query's payload (SvelteKit's: devalue's text in URL-safe base64) asks for such a page. */
function isSheetPage(payload: string) {
	try {
		const values = JSON.parse(atob(payload.replaceAll("-", "+").replaceAll("_", "/"))) as unknown[];
		// A list of values that refer to each other by index, the query itself first.
		const at = (values[0] as { pageSize?: number }).pageSize;
		return at !== undefined && values[at] === SHEET_PAGE;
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
