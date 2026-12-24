import * as v from "valibot";

import { batch, destinations } from "#lib/imports/server/index.ts";
import { orNotFound } from "#lib/server/records.ts";
import { forManagers } from "#lib/server/remote-functions.ts";
export const getSheets = forManagers.query(async () =>
	(await destinations()).map(({ key, label, headers }) => ({ key, label: label(), headers })),
);
export const importSheet = forManagers.command(
	v.object({
		target: v.string(),
		text: v.pipe(v.string(), v.maxLength(300000)),
		confirm: v.boolean(),
	}),
	async ({ target, text, confirm }) => {
		const sheet = (await destinations()).find((s) => s.key === target);

		return batch(orNotFound(sheet, m.settings_csv_title()), text, confirm);
	},
);
