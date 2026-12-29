/** Downloading a table's list as a spreadsheet (`sheet.ts`), from its View menu or sheet. */
import { toast } from "svelte-sonner";

import { currentDay } from "#lib/dates.ts";
import { saveWorkbook, toWorkbook } from "#lib/spreadsheet.ts";

import { ran } from "../form/submitted.ts";
import { getListSheet, hasListSheet, sheetColumns, sheetRows } from "./sheet.ts";
import type { useTableContext } from "./table.svelte.ts";

/** Call it while a component initializes; undefined where the list can't be downloaded. */
export function sheetDownload(table: ReturnType<typeof useTableContext>) {
	// (The mobile app can't save a file the page makes.)
	if (__MOBILE_BACKEND__ || !hasListSheet()) return undefined;
	const sheet = getListSheet();
	let downloading = $state(false);
	return {
		get disabled() {
			return downloading || sheet.loading;
		},
		async start() {
			downloading = true;
			// As the list is now: the user may go elsewhere while the rows come.
			const shown = sheetColumns(table.getAllLeafColumns());
			// oxlint-disable-next-line typescript/restrict-template-expressions
			const name = `${document.title} ${currentDay()}`;
			const notice = toast.loading(m.common_table_downloading());
			await ran(async () => {
				const rows = sheetRows(shown, await sheet.rows());
				saveWorkbook(await toWorkbook(rows), name);
			}, m.common_table_download_failed());
			toast.dismiss(notice);
			downloading = false;
		},
	};
}
