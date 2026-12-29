/**
 * The units chosen in the order form, in their order: the form's `equipmentIds` (`value`), or the
 * order's own units (`initial`) until the field has a value. With all of them taken off, none:
 * not the order's again.
 */
export const chosenUnitIds = (
	value: readonly string[] | undefined,
	initial: readonly number[],
): number[] => (value ? value.map(Number) : [...initial]);

/** A single unit and a whole site follow the same rule. Append the missing ids in
 * their original order, or remove the whole group if it was already selected. */
export function toggleUnits(chosen: readonly number[], ids: readonly number[]) {
	const group = new Set(ids);
	return ids.every((id) => chosen.includes(id))
		? chosen.filter((id) => !group.has(id))
		: [...new Set([...chosen, ...ids])];
}

export function moveUnit(chosen: readonly number[], index: number, by: -1 | 1) {
	const next = [...chosen];
	const to = index + by;
	if (index >= 0 && index < next.length && to >= 0 && to < next.length) {
		[next[index], next[to]] = [next[to], next[index]];
	}
	return next;
}
