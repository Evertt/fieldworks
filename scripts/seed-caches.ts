/** Give a new linked worktree its own copy of the main checkout's caches, before generate. */
import { execFileSync } from "node:child_process";
import {
	constants,
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	renameSync,
	rmSync,
	statSync,
} from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { backup, DatabaseSync } from "node:sqlite";

async function seed(main: string, directory: string) {
	const source = join(main, directory);
	if (existsSync(directory) || !existsSync(source)) return;

	mkdirSync(dirname(directory), { recursive: true });
	const temp = mkdtempSync(directory + "-seed-");
	try {
		// Vite Task may be writing to its SQLite database. Snapshot it through SQLite
		// and copy its immutable output archives, leaving locks and journals behind.
		const databases: string[] = [];
		cpSync(source, temp, {
			recursive: true,
			mode: constants.COPYFILE_FICLONE,
			filter(file) {
				if (basename(file) === "cache.db") databases.push(file);
				return !/(?:cache\.db.*|db_open\.lock|last-summary\.json)$/.test(file);
			},
		});
		for (const file of databases) {
			const db = new DatabaseSync(file, { readOnly: true });
			try {
				await backup(db, join(temp, relative(source, file)));
			} finally {
				db.close();
			}
		}
		renameSync(temp, directory);
	} finally {
		rmSync(temp, { recursive: true, force: true });
	}
}

async function seedWorktree() {
	if (process.env.CI || !existsSync(".git") || !statSync(".git").isFile()) return;
	const list = execFileSync("git", ["worktree", "list", "--porcelain", "-z"], { encoding: "utf8" });
	const main = list.split("\0", 1)[0].slice("worktree ".length);
	if (main === process.cwd() || !existsSync(join(main, "pnpm-lock.yaml"))) return;
	if (!readFileSync("pnpm-lock.yaml").equals(readFileSync(join(main, "pnpm-lock.yaml")))) return;

	for (const directory of ["node_modules/.vite/task-cache", "node_modules/.vitest-cache"]) {
		await seed(main, directory);
	}
}

// A cache miss or a concurrent clean must never break installation.
await seedWorktree().catch((error) => console.warn("Starting with cold caches.", error.message));
