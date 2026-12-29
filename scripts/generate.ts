/**
 * Writes the generated code the app and its type check need: the modules' registries and route
 * stubs (`scripts/modules.ts`), SvelteKit's types (`svelte-kit sync`) and paraglide's messages.
 * Run it with `pnpm generate`; `pnpm check` and `prepare` run it first.
 */
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";

const run = (command: string, args: string[]) => execFileSync(command, args, { stdio: "inherit" });

run("node", ["scripts/modules.ts"]);
// svelte-check's cache.
rmSync(".svelte-kit/.svelte-check", { recursive: true, force: true });
run("svelte-kit", ["sync"]);
// CI can restore these files before install (.github/actions/setup-tests). Otherwise Vite
// Task caches them separately from sync, which reads and writes its own inputs.
if (process.env.PARAGLIDE_PREBUILT !== "true") run("vpr", ["compile-messages"]);
