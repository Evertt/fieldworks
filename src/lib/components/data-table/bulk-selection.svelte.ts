import { type BulkTarget, MAX_BULK_RECORDS } from "./bulk-actions.ts";

interface Selection<Where> {
	rows: readonly { id: string }[];
	/** TanStack replaces this object on every selection edit, even if the same ids return. */
	selection: Record<string, boolean>;
	allLoaded: boolean;
	matching?: { key: string; count: number; where: Where };
}

/** Selecting all matches is an explicit choice for this query and this exact selection. */
export function bulkSelection<Where>(read: () => Selection<Where>) {
	let requested = $state.raw<Pick<Selection<Where>, "selection"> & { key: string }>();
	let busy = $state(false);
	function eligible() {
		const { matching, rows, allLoaded } = read();
		return allLoaded &&
			matching &&
			matching.count > rows.length &&
			matching.count <= MAX_BULK_RECORDS
			? matching
			: undefined;
	}
	function all() {
		const match = eligible();
		return match && requested?.key === match.key && requested.selection === read().selection
			? match
			: undefined;
	}

	return {
		get busy() {
			return busy;
		},
		async run<T>(action: () => Promise<T>) {
			busy = true;
			try {
				return await action();
			} finally {
				busy = false;
			}
		},
		get canSelectMatching() {
			return !!eligible() && !all();
		},
		get allMatching() {
			return !!all();
		},
		get count() {
			return all()?.count ?? read().rows.length;
		},
		selectMatching() {
			const match = eligible();
			if (match) requested = { key: match.key, selection: read().selection };
		},
		clear() {
			requested = undefined;
		},
		target(row?: { id: string }): BulkTarget<Where> {
			if (row) return { ids: [Number(row.id)] };
			const match = all();
			if (match) return { matching: match.where } as BulkTarget<Where>;
			return { ids: read().rows.map(({ id }) => Number(id)) };
		},
	};
}
