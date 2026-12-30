import { statusOf } from "#lib/errors/classify.ts";

export interface Intent {
	owner: string;
	id: string;
	number: string;
	text: string;
	key: string;
}
export type Pending = Intent & { scope: string; held: boolean; created: number };
type Store = {
	list: () => Promise<Pending[]>;
	add: (row: Pending) => Promise<void>;
	hold: (row: Pending) => Promise<void>;
	remove: (key: string) => Promise<void>;
};

/** Separate from the disposable offline answer cache. Resolve writes only after commit. */
export function phoneStore(scope: string): Store {
	async function transact<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>) {
		return new Promise<T>((resolve, reject) => {
			const request = indexedDB.open("field-notes", 1);
			request.onupgradeneeded = () =>
				request.result
					.createObjectStore("outbox", { keyPath: "key" })
					.createIndex("scope", "scope");
			request.onerror = () => reject(request.error);
			request.onsuccess = () => {
				const db = request.result;
				try {
					const tx = db.transaction("outbox", mode);
					tx.onabort = () => reject(tx.error);
					const result = run(tx.objectStore("outbox"));
					tx.oncomplete = () => resolve(result.result);
				} catch (error) {
					reject(error);
				} finally {
					db.close();
				}
			};
		});
	}
	return {
		list: () => transact<Pending[]>("readonly", (s) => s.index("scope").getAll(scope)),
		add: async (row) => {
			await transact("readwrite", (s) => s.add(row));
		},
		hold: async (row) => {
			await transact("readwrite", (s) => s.put({ ...row, held: true }));
		},
		remove: (key) => transact("readwrite", (s) => s.delete(key)),
	};
}

export async function deliver(
	store: Store,
	owner: string,
	scope: string,
	send: (note: Intent) => Promise<string>,
	retry?: string,
) {
	const rows = await store.list();
	for (const row of rows.sort((a, b) => a.created - b.created)) {
		if (row.owner !== owner || row.scope !== scope || (row.held && row.key !== retry)) continue;
		const { key, id, number, text } = row;
		let ack: string;
		try {
			ack = await send({ owner, key, id, number, text });
		} catch (error) {
			if (![400, 403, 404, 409, 422].includes(statusOf(error) ?? 0)) break;
			await store.hold(row);
			continue;
		}
		if (ack !== key) break;
		await store.remove(key);
	}
}

export const partition = (owner: string) => JSON.stringify([__MOBILE_BACKEND__, owner]);
export const wake = "field-note-saved";
export async function enqueue(input: Omit<Intent, "key">) {
	const scope = partition(input.owner);
	await phoneStore(scope).add({
		...input,
		key: crypto.randomUUID(),
		scope,
		held: false,
		created: Date.now(),
	});
	window.dispatchEvent(new Event(wake));
}
