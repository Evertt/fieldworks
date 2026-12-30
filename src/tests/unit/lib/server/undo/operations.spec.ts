import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { test, expect } from "vite-plus/test";

import { operations } from "#lib/server/undo/operations.ts";
import "#unit/lib/server/harness/index.ts";

const src = join(import.meta.dirname, "../../../../..");
const files = readdirSync(src, { recursive: true, encoding: "utf8" })
	.filter(
		(path) =>
			/\.(ts|svelte)$/.test(path) &&
			!path.split("/").some((part) => ["tests", "paraglide"].includes(part)),
	)
	.map((path) => ({ path, source: readFileSync(join(src, path), "utf8") }));

test("each operation is registered once under a unique stored name", () => {
	const names = operations().map((op) => op.name);
	expect(new Set(names).size).toBe(names.length);
	const declared = files.flatMap(({ source, path }) =>
		[...source.matchAll(/(?<!function )\bdefineOperation\s*(?:<[^()]*>)?\s*\(/g)].map((match) => {
			const name = source
				.slice(match.index + match[0].length)
				.match(/^\s*\{[^}]*?\bname:\s*"([^"]+)"/);
			expect(name, path).not.toBeNull();
			return name![1];
		}),
	);
	// A way back that others bring their own `apply` to (`recordDelete`).
	const ways = files.flatMap(({ source }) =>
		[...source.matchAll(/: Pick<Operation, "name" \| "undo"> = \{\s*name: "([^"]+)"/g)].map(
			([, name]) => name,
		),
	);
	expect([...declared, ...ways].sort()).toEqual(names.sort());
});

test("each activity reader has a decision about reversed changes", () => {
	const decisions = {
		"lib/components/activity/activity.remote.ts": "audit history shows both",
		"lib/server/activity/feed.ts": "ignore reversed deletions when finding the current link",
		"lib/equipment/server/timeline.ts": "omit reversed service events",
		"lib/orders/server/journey.ts": "ignore reversed departures and work starts between visits",
		"lib/orders/server/time.ts": "only field departures and starts, never undoable",
		"lib/server/notifications/rules.ts": "ignore both when finding the previous author",
		"lib/server/notifications/notifications.ts": "neither entry rings the bell",
		"lib/server/push/subscriptions.ts": "only the newest entry's id, whatever it says",
		"routes/notifications/[id]/+server.ts": "the page of a record, whatever happened to it since",
		"modules/condition/server/history.ts": "omit reversed completions",
		"modules/docks/board/board.remote.ts": "only door alerts and escalations, never undoable",
		"routes/(mobile)/(customer)/portal/customer.remote.ts":
			"only field departures feed the portal timeline, never undoable",
		"lib/server/activity/version.ts": "omit both for the newest effective version",
		"lib/server/undo/run.ts": "count every entry made by apply",
	};
	expect(
		files
			.filter((f) => /\.from\(\s*(?:activity|sameSubject)\s*\)/.test(f.source))
			.map((f) => f.path)
			.sort(),
		"Decide whether each new reader needs both entries or should filter with stillStands(activity).",
	).toEqual(Object.keys(decisions).sort());
});
