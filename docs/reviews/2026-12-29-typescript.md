# TypeScript compiler trial

Keep `svelte-check` for the app. The standalone Rust compiler
[`tsrs` 7.1](https://oxc.void.app/blog/2026-12-18-tsrs-7-1) was much faster on the same
TypeScript inputs, but neither standalone compiler checked the Svelte app successfully.
The Worker passed with both. Switching just that step would save under a second locally
on a cache miss, and Vite Task already reuses it when the inputs match.

## Local measurements

Apple silicon, Node 24.24.0, TypeScript 6.0.3, tsrs 7.1.0 and svelte-check 4.7.6. Times
are elapsed seconds. Memory is peak resident size in MiB from macOS `/usr/bin/time -lp`.
The Worker figures are medians of three runs. Each larger comparison ran once.

| Input                       | tsc               | tsrs             | Errors from each |
| --------------------------- | ----------------- | ---------------- | ---------------- |
| Worker                      | 0.98 s, 381 MiB   | 0.10 s, 71 MiB   | 0                |
| App tsconfig alone          | 38.48 s, 2560 MiB | 1.89 s, 851 MiB  | 31               |
| Generated Svelte TypeScript | 54.85 s, 2828 MiB | 2.58 s, 1008 MiB | 237              |

Both compilers found the same 13 project files for the Worker and caught a deliberate
string-to-number assignment in a temporary project extending its config. For the app the
error codes and locations matched. The root config alone misses Svelte component exports.
The generated project also lost type information for imports through package aliases.
Changing path mappings in a temporary copy reduced the errors, but did not eliminate them.

## Repeating the comparison

After `pnpm generate`, run each compiler with `--noEmit --pretty false` and the same
`-p cloudflare` or `-p tsconfig.json`. To test the generated project, run
`pnpm exec svelte-check --incremental` and use `-p .svelte-kit/.svelte-check/tsconfig.json`
with a new `--tsBuildInfoFile` path for each compiler. The generated-project timings cover
only the compiler step. The regular `pnpm exec svelte-check` took 61 seconds and reported
zero errors and 207 warnings. Require comparable Svelte diagnostics before switching.
