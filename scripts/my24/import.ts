import { existsSync, readFileSync, statSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { budgets } from "./budgets.ts";
import { files, store, discard } from "./files.ts";
import { invoices } from "./invoices.ts";
import { materials } from "./materials.ts";
import { orders } from "./orders.ts";
import { owners, people, equipment, partners } from "./people.ts";
import { Plan, hash } from "./plan.ts";
import { purchasing } from "./purchasing.ts";
import { quotations } from "./quotations.ts";
import { reconcile } from "./reconcile.ts";
import { readSource } from "./source.ts";
import { workforce } from "./time.ts";
import { trips } from "./trips.ts";

export interface Options {
	folder: string;
	organization: string;
	database: string;
	media: string;
	dryRun: boolean;
	publishPhotos: boolean;
}

// An offline file is also the dry-run snapshot. Never let SQLite create a
// database, lock, SHM or recovery journal in a dry run.
function snapshot(file: string) {
	for (const suffix of ["-wal", "-journal"]) {
		if (existsSync(file + suffix) && statSync(file + suffix).size)
			throw Error("close Fieldworks and checkpoint the database before importing");
	}
	return readFileSync(file);
}

function commit(plan: Plan, options: Options, baseline: string) {
	const created: string[] = [];
	// File keys are immutable. Failed writes cannot replace live objects.
	const db = new DatabaseSync(options.database);
	try {
		db.exec("pragma foreign_keys=on; begin immediate");
		if (
			hash(readFileSync(options.database)) !== baseline ||
			(existsSync(options.database + "-wal") && statSync(options.database + "-wal").size)
		)
			throw Error("database changed since validation");
		store(plan, options.media, true, created);

		const prepared = new Map<string, ReturnType<DatabaseSync["prepare"]>>();
		for (const { sql, args } of plan.statements) {
			const statement = prepared.get(sql) ?? db.prepare(sql);
			prepared.set(sql, statement);
			statement.run(...args);
		}
		if (db.prepare("pragma foreign_key_check").get()) throw Error("foreign key check failed");
		db.exec("commit");
	} catch (error) {
		if (db.isTransaction) db.exec("rollback");
		discard(created);
		throw error;
	} finally {
		db.close();
	}
}

export function migrateFolder(options: Options, log: (report: ReturnType<Plan["report"]>) => void) {
	const source = readSource(options.folder);
	const image = snapshot(options.database);
	const baseline = hash(image);
	// A deserialized database has no WAL. The closed main file is checkpointed.
	if (image[18] === 2 && image[19] === 2) {
		image[18] = 1;
		image[19] = 1;
	}
	const memory = new DatabaseSync(":memory:");
	try {
		memory.deserialize(image);
		memory.exec("pragma foreign_keys=on; pragma temp_store=memory; begin");
		const p = new Plan(memory, source, options.organization);
		const owner = owners(p);
		budgets(p, owner);
		const team = people(p, owner);
		const peers = partners(p);
		const places = equipment(p, owner);
		const work = orders(p, owner, team, peers);
		const stock = materials(p, places.units, work);
		purchasing(p, stock.catalog);
		quotations(p, owner, stock.catalog, work.jobs);
		invoices(p, work.jobs);
		const leave = workforce(p, team.workers);
		trips(p, team.workers, work.jobs);
		files(p, places, work, options.publishPhotos);
		try {
			store(p, options.media, false, []);
		} catch {
			p.errors.push("destination file conflict or invalid storage path");
		}
		if (!p.errors.length) reconcile(p, work.jobs, stock, leave);
		const report = p.report();
		log(report);
		if (report.errors.length) throw Error("validation failed, no changes");
		if (!options.dryRun && p.statements.length) commit(p, options, baseline);
		return report;
	} finally {
		memory.close();
	}
}
