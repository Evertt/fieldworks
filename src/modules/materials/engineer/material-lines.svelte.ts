import { lineItems } from "#lib/components/form/line-items.svelte.ts";

import { lineSnapshot } from "../line-snapshot.ts";

export interface SavedLine {
	id: number;
	materialId: number;
	quantity: number;
	locationId: number | null;
	place: string | null;
}

/** A line as the form has it, whose ids are text. */
interface Row {
	id: string;
	materialId: string;
	quantity: number;
	locationId: string;
}

const asRow = ({ id, materialId, quantity, locationId }: SavedLine): Row => ({
	id: String(id),
	materialId: String(materialId),
	quantity,
	locationId: locationId ? String(locationId) : "",
});

const sameUse = (row: Row, saved: SavedLine) => {
	const { materialId, quantity, locationId } = asRow(saved);
	return (
		row.materialId === materialId && row.quantity === quantity && row.locationId === locationId
	);
};

/**
 * The materials an engineer is entering, beside those the server has (`saved`), which a colleague or
 * the office can change meanwhile.
 */
export class MaterialLines {
	#saved: () => SavedLine[];
	/** What was saved when they started. */
	#original = $state.raw<SavedLine[]>([]);
	#items;
	/** The server refused the last save, as what was saved had changed. */
	#refused = $state(false);
	/** The rows as last sent: they can be edited before the answer reaches the phone. */
	#sent: { key: string; row: Row }[] = [];

	constructor(saved: () => SavedLine[]) {
		this.#saved = saved;
		this.#original = saved();
		this.#items = lineItems(() => this.#original.map(asRow));
	}

	get rows() {
		return this.#items.rows;
	}
	/** Without the blank row a search adds, which doesn't mean a part was used. */
	chosen = $derived.by(() => this.rows.filter((row) => row.materialId));
	dirty = $derived(
		this.chosen.length !== this.#original.length ||
			this.chosen.some((row, i) => {
				const was = this.#original[i];
				return row.id !== String(was.id) || !sameUse(row, was);
			}),
	);

	/** What they started from, for the server to compare with. */
	baseline = $derived(lineSnapshot(this.#original));
	/** Whether something else was saved since. */
	outdated = $derived.by(() => this.baseline !== lineSnapshot(this.#saved()));
	conflict = $derived((this.outdated && this.dirty) || this.#refused);

	add = (row: Row) => this.#items.add(row);
	remove = (index: number) => this.#items.remove(index);

	/** Starts over from what's saved now. */
	restart() {
		this.#refused = false;
		this.#original = this.#saved();
		this.#items.restart();
	}

	sending() {
		this.#sent = $state.snapshot(this.rows).map(({ key, ...row }) => ({ key, row }));
	}
	refuse() {
		this.#refused = true;
	}

	/** Whether what was sent is what's saved now. If so, later edits continue from there. */
	reconcile() {
		const saved = this.#saved();
		if (this.#sent.length !== saved.length) return false;
		if (!this.#sent.every(({ row }, i) => sameUse(row, saved[i]))) return false;
		this.#original = saved;
		for (const row of this.rows) {
			const index = this.#sent.findIndex(({ key }) => key === row.key);
			if (index !== -1) row.id = String(saved[index].id);
		}
		return true;
	}
}
