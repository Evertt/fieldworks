/**
 * A spreadsheet download uses the same query as a table. Its reserved page size is how
 * the server and both device caches recognise it, including requests from installed apps.
 */
export const SHEET_PAGE = 500;

export const isDownloadPageSize = (size: unknown) => size === SHEET_PAGE;

/** Keep the list's filters, grouping and sort order as the download moves through its pages. */
export function downloadPage<Query extends { pageIndex: number; pageSize: number }>(
	query: Query,
	pageIndex: number,
) {
	return { ...query, pageIndex, pageSize: SHEET_PAGE };
}
