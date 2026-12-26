/**
 * The remote queries whose answers no device keeps, by name: the service worker's cache
 * (`src/service-worker/index.ts`) and the mobile app's (`src/mobile/offline.ts`) both leave them out,
 * besides those only one of them does.
 */
export const neverKept = [
	/** Offers are only good for the moment they're asked for. */
	"getOpenOffers",
	/** One answer for each few letters typed would pile up. */
	"findRecords",
	/** Where engineers last were: they're told it's gone after a day, and when they stop. */
	"getPositions",
];
