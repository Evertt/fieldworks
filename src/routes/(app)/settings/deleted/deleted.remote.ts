import { refreshRequested } from "#lib/server/lists/index.ts";
import { forManagers } from "#lib/server/remote-functions.ts";
import { deletedList } from "#lib/undo/deleted/deleted-list.ts";
import {
	changeDeletions,
	deletedFacets,
	deletedRows,
	deletionTarget,
} from "#lib/undo/deleted/server/deleted.ts";

export const getDeleted = forManagers.query(deletedList.query, deletedRows);
export const getDeletedFacets = forManagers.query(deletedList.where, deletedFacets);
export const restoreDeleted = forManagers.command(deletionTarget, async (target) => {
	const answer = await changeDeletions("restore", target, { link: true });
	await refreshRequested(getDeleted, getDeletedFacets);
	return answer;
});
export const eraseDeleted = forManagers.command(deletionTarget, async (target) => {
	const answer = await changeDeletions("erase", target);
	await refreshRequested(getDeleted, getDeletedFacets);
	return answer;
});
