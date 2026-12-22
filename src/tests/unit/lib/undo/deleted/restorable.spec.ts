import { readFileSync } from "node:fs";

import { expect, test, vi } from "vite-plus/test";

import { defineRemoval } from "#lib/server/records.ts";
import { kinds } from "#lib/undo/deleted/deleted-list.ts";

vi.mock("#lib/server/records.ts", () => ({ defineRemoval: vi.fn(), lookupBy: vi.fn() }));

test("Recently deleted lists exactly the subjects kept by removals and the order delete", async () => {
	// Load the order operation here because it also imports module removals through their hooks.
	const { orderDelete } = await import("#lib/orders/server/operations.ts");
	const files = import.meta.glob(["/src/**/server/**/*.ts", "/src/**/*.server.ts", "!**/tests/**"]);
	for (const [path, load] of Object.entries(files)) {
		if (readFileSync(`.${path}`, "utf8").includes("defineRemoval")) await load();
	}
	// Read each rule's actual subject, whether it uses a local or an imported maker.
	const removed = vi.mocked(defineRemoval).mock.calls.map(([rule]) => rule.subject({ id: 1 }).type);
	expect(new Set(kinds)).toEqual(new Set([...removed, orderDelete.type]));
	// It loads most of the server code, which takes a while on a busy machine.
}, 60_000);
