import { beforeAll, expect, test } from "vite-plus/test";

import { draftParts } from "#lib/orders/extensions.ts";
import { db } from "#lib/server/db/index.ts";
import { collect } from "#lib/server/extensions.ts";
import { as, north, organizationId, rows } from "#unit/lib/server/harness/index.ts";

const org = organizationId("north");

beforeAll(async () => {
	await rows(
		`insert into material(organization_id,sku,name,unit,unit_price,stock)
		select ?, 'M-' || key, value, 'pcs', 100, 1 from json_each(?)`,
		[
			org,
			JSON.stringify([
				"Handzender 433 MHz",
				"Handzender 868 MHz",
				"Remote control 2 channels",
				"Montageset voor handzender",
				"Mounting kit for remote control",
				"Looprol lang",
				"Track roller short",
				"Bodemafdichting",
				"Bottom seal",
				"End cap",
				"Fotocel",
				"Photocell",
				"Controller",
				"Capacitor",
				"Wire rope",
				"Staalkabel",
				"Trekkoord",
				"Europe adapter",
				"Besturingsprint",
				"Torsieveer",
				"Pull rope",
				"Trackroller",
				"Geleideroller",
				"Endcap",
				"Keyfob 433",
			]),
		],
	);
	await rows(
		`insert into material(organization_id,sku,name,unit,unit_price,stock)
		values(?, 'M-0', 'Handzender south', 'pcs', 100, 1)`,
		[organizationId("south")],
	);
	await rows(
		`with recursive n(i) as (values(1) union all select i+1 from n where i<25)
		insert into material(organization_id,sku,name,unit,unit_price,stock)
		select ?, 'KIT-'||i, 'Set voor rails with screws '||i, 'pcs', 100, 1 from n`,
		[org],
	);
});

async function names(text: string, limit = 20) {
	const words = text.toLowerCase().split(" ");
	const matches = await as(north.engineer, () => collect(draftParts, { runner: db, words, limit }));
	return matches.flat().map((item) => item.name);
}

test.each([
	"Neem twee afstandsbedieningen mee voor morgen",
	"Bring handsets with batteries",
	"key fob",
])("keeps every visible remote variant without its mounting kits for %s", async (text) => {
	expect(await names(text, 4)).toEqual([
		"Handzender 433 MHz",
		"Handzender 868 MHz",
		"Remote control 2 channels",
		"Keyfob 433",
	]);
	expect(await names(text, 2)).toEqual([]);
});

test("explicit kits and exact SKUs still reach the model", async () => {
	expect(await names("montageset voor handzender")).toContain("Montageset voor handzender");
	expect(await names("mounting kit for handset")).toContain("Mounting kit for remote control");
	expect(await names("m-3 handsets", 2)).toEqual(["Montageset voor handzender"]);
});

test.each([
	["wieltjes", ["Looprol lang", "Track roller short", "Trackroller", "Geleideroller"]],
	["looprollen", ["Looprol lang", "Track roller short", "Trackroller", "Geleideroller"]],
	["onderrubber", ["Bodemafdichting", "Bottom seal"]],
	["photo eyes", ["Fotocel", "Photocell"]],
	["end caps", ["End cap", "Endcap"]],
	["wire ropes", ["Wire rope", "Staalkabel"]],
	["trekkoord", ["Trekkoord", "Pull rope"]],
	["wire and pull ropes", ["Wire rope", "Trekkoord", "Pull rope"]],
	["print en veer", ["Besturingsprint", "Torsieveer"]],
])("retrieves trade names and plurals for %s", async (text, expected) => {
	expect(await names(text)).toEqual(expected);
});
