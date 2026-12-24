import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { expect, test } from "vite-plus/test";

test.each(["drizzle/0055", "cloudflare/migrations/0047"])(
	"%s preserves live and undoable automation limits",
	(path) => {
		const db = new DatabaseSync(":memory:");
		try {
			db.exec(`pragma foreign_keys=off;
create table automation(id integer primary key,only_type text,only_priority text);
insert into automation values(1,'repair','urgent'),(2,null,null);
create table deletion_row(table_name text,cleared integer,"values" text);
insert into deletion_row values('automation',0,'{"only_type":"repair","only_priority":null,"id":5}');`);
			db.exec(readFileSync(path + "_automation-filters.sql", "utf8"));
			expect(db.prepare("select * from automation order by id").all()).toMatchObject([
				{ only_types: '["repair"]', only_priorities: '["urgent"]' },
				{ only_types: "[]", only_priorities: "[]" },
			]);
			expect(
				JSON.parse(String(db.prepare('select "values" from deletion_row').get()?.values)),
			).toEqual({ id: 5, only_types: '["repair"]', only_priorities: "[]", limit_customers: 0 });
		} finally {
			db.close();
		}
	},
);
