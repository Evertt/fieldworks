/**
 * SvelteKit loads the entire environment, so Vite Task would include even a new runner's job ID
 * in svelte-check's cache key. Give the checks a stable environment before starting Vite Task.
 * The project files (including .env) are still tracked by the tasks that read them.
 */
import { spawnSync } from "node:child_process";

const env = Object.fromEntries(
	Object.entries(process.env).filter(([key]) =>
		/^(PATH|HOME|USERPROFILE|SystemRoot|TMPDIR|TEMP|CI|TZ|LANG|NODE_OPTIONS|NODE_ENV|ADAPTER|MOBILE_BACKEND|PUBLIC_.*|VITE_.*)$/i.test(
			key,
		),
	),
);
const result = spawnSync("vp", ["run", "check:code", ...process.argv.slice(2)], {
	env,
	stdio: "inherit",
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
