import { defineCollector } from "#lib/extensions/define.ts";
import type { Transaction } from "#lib/server/db/index.ts";

/** Each destination validates against a single transaction. Writes wait for the full preview. */
export type CsvRow = Record<string, string>;
export interface ImportChange {
	existing: boolean;
	apply: () => Promise<void>;
}
export type CheckRow = (row: CsvRow) => Promise<ImportChange | string>;
export interface Destination {
	key: string;
	label: () => string;
	headers: string[];
	check: (tx: Transaction) => CheckRow;
}
export const spreadsheets = defineCollector<void, Destination>("imports.spreadsheets", {
	onError: "fail",
});
