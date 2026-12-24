import { db } from "#lib/server/db/index.ts";

import { parseCsv } from "../csv.ts";
import type { Destination, ImportChange } from "../extensions.ts";

type Report = {
	line: number;
	name: string;
	key: string;
	problem: string | null;
	existing: boolean;
};
export async function batch(target: Destination, text: string, confirm: boolean) {
	const [head, ...rows] = parseCsv(text);
	const bad = (problem: string) => ({ problem, rows: [] as Report[], saved: false });
	if (
		!head ||
		head.malformed ||
		head.cells.length !== target.headers.length ||
		!target.headers.every((name) => head.cells.includes(name))
	)
		return bad(m.settings_csv_headers());
	if (!rows.length || rows.length > 500) return bad(m.settings_csv_limit());
	return db.transaction(async (tx) => {
		const check = target.check(tx);
		const result: Report[] = [];
		const changes: ImportChange[] = [];
		for (const { line, cells, malformed } of rows) {
			const row = Object.fromEntries(head.cells.map((key, i) => [key, cells[i] ?? ""]));
			const key = row[target.headers[0]];
			const change =
				malformed || cells.length !== head.cells.length
					? m.settings_csv_malformed()
					: !key || key.length > 100 || /[/?#\\\p{Cc}]/u.test(key) || key === "." || key === ".."
						? m.settings_csv_key()
						: await check(row);
			const problem = typeof change === "string" ? change : null;
			if (typeof change !== "string") changes.push(change);
			result.push({
				line,
				name: [row.name, row.site].filter(Boolean).join(" · "),
				key,
				problem,
				existing: typeof change !== "string" && change.existing,
			});
		}
		const saved = confirm && changes.length === rows.length;
		if (saved) for (const change of changes) await change.apply();
		return { problem: null, rows: result, saved };
	});
}
