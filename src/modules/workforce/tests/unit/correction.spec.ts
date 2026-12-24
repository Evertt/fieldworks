import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { expect, test } from "vite-plus/test";

test.each(["drizzle", "cloudflare/migrations"])(
	"%s preserves timed, overnight and untimed totals, including Undo",
	(folder) => {
		const file = readdirSync(folder).find((name) =>
			name.endsWith("_workforce-time-correction.sql"),
		);
		const db = new DatabaseSync(":memory:");
		try {
			db.exec(`create table workforce_time(start text,"end" text,minutes integer);
		create table deletion_row(table_name text,"values" text);
		insert into workforce_time values('08:00','16:00',450),('23:45','00:30',55),(null,null,120);
		insert into deletion_row select 'workforce_time',json_object('start',start,'end',"end",'minutes',minutes) from workforce_time;`);
			db.exec(readFileSync(folder + "/" + file, "utf8"));
			const expected = [
				{ minutes: 450, correction: -30 },
				{ minutes: 55, correction: 10 },
				{ minutes: 120, correction: 0 },
			];
			expect(
				db.prepare("select minutes,correction_minutes correction from workforce_time").all(),
			).toEqual(expected);
			expect(
				db
					.prepare(
						`select json_extract("values",'$.minutes') minutes, coalesce(json_extract("values",'$.correction_minutes'),0) correction from deletion_row`,
					)
					.all(),
			).toEqual(expected);
		} finally {
			db.close();
		}
	},
);

test("non-order work uses the order calculation for signed corrections", () => {
	const source = readFileSync("src/modules/workforce/server/write.ts", "utf8");
	expect(source).toMatch(/payableMinutes\(\{/);
});
