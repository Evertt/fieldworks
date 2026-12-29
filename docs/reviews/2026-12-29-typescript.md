# TypeScript compiler trial

## Checking the app through Svelte

`pnpm run check` uses Rust for the app locally. CI runs standard `svelte-check` with
TypeScript 6, available locally through `pnpm run check:standard`.
Both run the same generation, lint, formatting and Worker checks.
The app checks have separate Vite Task cache entries, so switching compilers can
never replay a result from the other compiler.

On Apple silicon with Node 24.24.0, the median uncached app check went from **62.99 s
to 9.95 s** (6.3×). Each run started a new process after generation, with
`--output machine-verbose`, without Vite Task caching or `--incremental`. These are
wall times for the complete Svelte check, including the Svelte and CSS diagnostics.

| Checker                     | Compiler         |   Run 1 |   Run 2 |   Run 3 |
| --------------------------- | ---------------- | ------: | ------: | ------: |
| Original svelte-check 4.7.6 | TypeScript 6.0.3 | 63.26 s | 62.57 s | 62.99 s |
| Patched svelte-check 4.8.2  | tsrs 7.1.0       | 10.05 s |  9.95 s |  9.64 s |

To isolate the compiler change, one more run used svelte-check 4.8.2 for both
backends in the same checkout. TypeScript took 60.71 s and tsrs took 9.73 s.
All diagnostic records matched.

### Diagnostic coverage

All six runs returned the same 207 warnings in 117 files and zero errors. Comparing
the compiler file lists after mapping virtual Svelte files back to source gave the
same 3,128 project files outside dependencies. The experimental API's CLI summary
counts Svelte files and files with diagnostics differently from the default checker.

In two disposable checkouts, a broken example with a syntax error, invalid types,
missing component props, a template error, an unclosed block, a rune, CSS, accessibility
and a SvelteKit route produced 15 errors and 209 warnings with each checker.
One range differed. The original checker placed the route error at zero-based
column 120 in generated code. The Rust integration pointed to the offending property
at column 49 in the source. All messages and codes matched.

### Why the experimental API

[Svelte's TypeScript 7 support](https://github.com/sveltejs/language-tools/tree/master/packages/svelte-check#typescript-7-experimental)
can use tsrs alongside TypeScript 6. The `--tsgo` content mapper missed nine of ten
errors when a syntax error was present and lost the implicit type of a SvelteKit
load event. We use `--tsgo-experimental-api` to keep SvelteKit's in-memory types.
This is a legacy experimental interface. Recheck it before upgrading either package.

`patches/svelte-check@4.8.2.patch` keeps semantic and suggestion checks running
alongside syntax checks, preserves filename case and matches the standard checker's
diagnostic source field. It only changes the experimental API.

Run `pnpm run check:compare` after upgrades. It first verifies that three simultaneous
errors in a temporary project are caught. It then times both installed backends on
the app and compares every machine-readable diagnostic, ignoring timestamps and
order. It fails on differences, including ranges. It checks agreement, so still
run `pnpm run check` to require an error-free build.

## Earlier standalone compiler trial

The standalone Rust compiler
[`tsrs` 7.1](https://oxc.void.app/blog/2026-12-18-tsrs-7-1) was much faster on the same
TypeScript inputs, but neither standalone compiler checked the Svelte app successfully.
The Worker passed with both. Switching just that step would save under a second locally
on a cache miss, and Vite Task already reuses it when the inputs match.

### Local measurements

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

### Repeating the standalone comparison

After `pnpm generate`, run each compiler with `--noEmit --pretty false` and the same
`-p cloudflare` or `-p tsconfig.json`. To test the generated project, run
`pnpm exec svelte-check --incremental` and use `-p .svelte-kit/.svelte-check/tsconfig.json`
with a new `--tsBuildInfoFile` path for each compiler. The generated-project timings cover
only the compiler step. The regular `pnpm exec svelte-check` took 61 seconds and reported
zero errors and 207 warnings. Require comparable Svelte diagnostics before switching.
