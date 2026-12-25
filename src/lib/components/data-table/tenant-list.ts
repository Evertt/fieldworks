/**
 * A list as the tenant has it: with the columns of its modules (`module-columns.ts`), whose
 * parameters the URL may hold. The page of a list that takes them reads its URL by this one:
 *
 * ```svelte
 * const list = $derived(await tenantList(equipmentList, getTenantModules()));
 * const equipment = listQueries(() => list, getEquipmentList, getEquipmentFacets);
 * ```
 */
import { columnContributions } from "#lib/extensions/contributions.gen.ts";
import { loadContributions } from "#lib/extensions/define.ts";

import { extendList, type List } from "./list-definition.ts";

/** `list` with the columns of `modules` (the query itself, unawaited, see `loadContributions()`). */
export async function tenantList<C>(
	list: List<C>,
	modules: readonly string[] | PromiseLike<readonly string[]>,
): Promise<List<C>> {
	if (!list.point) return list;
	const loaded = await loadContributions(columnContributions, list.point, modules);
	return extendList(
		list,
		loaded.flatMap(({ value }) => value ?? []),
	);
}
