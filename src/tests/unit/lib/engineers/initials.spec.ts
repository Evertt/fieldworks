import { expect, test } from "vite-plus/test";

import { initials } from "#lib/engineers/index.ts";

test.for([
	["Tom de Wit", "TW"],
	["Cher", "C"],
	["  émile   zola ", "ÉZ"],
	["", ""],
])("the initials of %s", ([name, short]) => {
	expect(initials(name)).toBe(short);
});
