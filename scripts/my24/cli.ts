import { parseArgs } from "node:util";

import { migrateFolder } from "./import.ts";

try {
	const { values, positionals } = parseArgs({
		allowPositionals: true,
		options: {
			organization: { type: "string" },
			database: { type: "string" },
			media: { type: "string" },
			"dry-run": { type: "boolean" },
			"publish-photos": { type: "boolean" },
		},
	});
	const file = values.database ?? process.env.DATABASE_URL;
	if (
		positionals.length !== 1 ||
		!values.organization ||
		!file ||
		/^(?!file:)\w+:|[?#]|^file:\/\//.test(file)
	)
		throw Error(
			"Usage: pnpm import:my24 <folder> --organization <slug> --database <local.db> [--media <folder>] [--dry-run] [--publish-photos]",
		);
	const dryRun = Boolean(values["dry-run"]);
	migrateFolder(
		{
			folder: positionals[0],
			organization: values.organization,
			database: file.replace(/^file:/, ""),
			media: values.media ?? process.env.PHOTOS_DIR ?? ".photos",
			dryRun,
			publishPhotos: Boolean(values["publish-photos"]),
		},
		(report) => console.log(JSON.stringify(report, null, 2)),
	);
	console.error(dryRun ? "Dry run passed, nothing written." : "Import complete.");
	console.error(
		Math.round(performance.now()) +
			" ms, " +
			Math.ceil(process.resourceUsage().maxRSS / 1024) +
			" MiB peak RSS",
	);
} catch (e) {
	console.error(e instanceof Error ? e.message : "Import failed");
	process.exitCode = 1;
}
