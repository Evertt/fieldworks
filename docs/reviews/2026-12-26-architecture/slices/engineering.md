# Reviewer `engineering`: the system that builds and guards the system

Commit f29e6e3c, read only. No test, build or generator was run. **[O]** = observed (a count by command
or code read), **[I]** = inferred. Scripts are in this folder: `tests.py`, `cost.py`, `agg.py`,
`mig.py`, `wikiline.py`, `wikitouch.py`, `guards.py`, `buckets.py`, `scope.mjs`, `engine.mjs`,
`sqlscope2.mjs`.

## 1. How the slice really works

```
 facts in code ──► generators (11, each with its own reader) ──► *.gen.ts, stubs, SQL ×2, snapshots
      │
      ├──► copies kept by hand: seeds, wiki en+nl, data-model parts, files.json, sweeps, kit.md
      │         ▲
      │         └── guard specs hold the copies and the conventions together (56 files, 7,318 lines)
      └──► tests: component │ unit │ server harness │ e2e on a production build
```

**Concepts.** A convention gets a helper (the kit), a line in `docs/agents/kit.md`, and a spec that reads
source text and refuses the hand-written form. A fact needed in two places gets either a generator or
a spec that compares the copies.

**State and owner.** The Drizzle schema owns the tables. Two migration streams and a snapshot per
migration derive from it. `global-setup.ts` builds one seeded database per run, and each harness spec
gets a file copy of it (`src/tests/unit/lib/server/harness/setup.ts`). E2e has one server and one copy
per lane.

**Decisions that shape it.** (1) Conventions are checked by spelling, after the fact. (2) Tests run the
real remote functions on real SQL. (3) Seeds are written beside the write path. (4) The wiki is written
in two full languages, page by page.

**Workflows traced [O]**

1. **A server spec's call.** `submit()` → `answer()` → SvelteKit's `fn` → `gated()`
   (`remote-functions.ts`) → handler → `db` → `parameterCheck.logQuery` (`src/lib/server/db/index.ts:17-22`)
   → answer or issues (`harness/calls.ts:126-189`). Every call in every harness spec passes `answer()`, and
   every statement passes `logQuery`. Both are single points where a guarantee can be checked.
2. **A failure halfway.** The order form deletes `order_site`, updates the order and its units, then
   `change.finish()` may throw a `Refused` (`src/lib/orders/order.remote.ts`, the `existing` branch). The
   throw leaves the transaction callback, so both wrappers roll back: `drizzleQueued()` in `serialize.ts`,
   and `storage.transaction()` at `durable.ts:70-80`. The `afterCommit` callbacks never run, `gated()` turns
   the refusal into issues, and `submit()` answers a 400. This is sound.
3. **A schema change.** `pnpm db:generate` writes SQL, a snapshot and a journal line twice. Production
   migrates when the Durable Object starts (`cloudflare/entry.ts:49`). Tests and dev run the _other_ stream
   (`drizzle.config.ts:8`), which production never runs.
4. **A failed test file.** `scripts/test.ts:39-53` reruns each failed file once, with a fresh server and
   database. If it passes, the run passes, and the first failure is visible only in the log.

### What 116,806 lines of test buy [O]

777 files, 4,750 tests (`tests.py`).

| Kind                   | Files | Lines  | Tests | Summed seconds (24 Dec, under load) |
| ---------------------- | ----- | ------ | ----- | ----------------------------------- |
| Component (browser)    | 82    | 7,972  | 449   | 556                                 |
| Harnesses, support     | 65    | 3,998  |       |                                     |
| E2e, with helpers      | 166   | 25,780 | 698   | 2,469                               |
| Pure or isolated unit  | 238   | 31,714 | 2,000 | 323 (shared + isolated projects)    |
| Specs that read files  | 67    | 9,625  | 367   | in the row above                    |
| Server specs (harness) | 159   | 37,717 | 1,226 | 928                                 |

- A full run takes about 8.5 minutes of wall time (project notes, 18 Nov; not re-measured).
- **E2e is 58% of the summed seconds for 15% of the tests.** By family: section pages 1,105 s; lists, ranges
  and views 392 s; live and undo 358 s; tenancy, access and auth 351 s; portals and planner 263 s.
- The server harness is the best value: 1,226 tests on real SQL in 928 summed seconds.
- October's work cut e2e from 900 to 506 tests. It is 698 again.

### What a feature costs [O]

Added lines, without snapshots (`cost.py`; the classification by path is mine).

| Feature                          | Files | Lines   | Feature | Tests   | Bookkeeping                               |
| -------------------------------- | ----- | ------- | ------- | ------- | ----------------------------------------- |
| Unsigned completion `d12013e6`   | 25    | 308     | 50%     | 29%     | 19%                                       |
| Job over several days `ff804b81` | 48    | 1,030   | 70%     | 23%     | 6%, then `6cc38df6` with 31 files of docs |
| Map `22bba837`                   | 65    | 2,207   | 49%     | 17%     | 33%                                       |
| Purchasing `67edcd99`            | 45    | 2,199   | 61%     | 10%     | 27%                                       |
| Loose parts `09497303`           | 43    | 1,259   | 61%     | 27%     | 10%, then `6a913e6c`                      |
| **All 328 commits since 1 Dec**  |       | 127,263 | **51%** | **21%** | **27%**                                   |

Bookkeeping in that total: docs 4.4%, messages 3.7%, importer 3.4%, wiki 3.2%, seeds 2.5%, migrations 1.5%.
Each schema change adds about 33,000 snapshot lines on top: 1,156,886 since 1 December, nine times
everything else together.

**Derivable bookkeeping:** the second migration, snapshots, wiki line numbers, the wiki's structural twin,
document sweeps and mobile lists. **Not derivable:** message texts, prose, a seed scenario.

## 2. Repeated solutions

| Problem                              | Implementations                                                                                                                                                                                                           | Shared                                                 | Must stay different                    | Share instead; owner                                | Goes away                                    | Risk   |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | -------------------------------------- | --------------------------------------------------- | -------------------------------------------- | ------ |
| Read all source and refuse a form    | 47 of 56 guard files list files themselves; 10 regex comment strippers in 4+ variants (`shells.spec.ts:146`, `domain-boundaries.spec.ts:67`, `hand-written.spec.ts:22`, `remote-functions.spec.ts:267`); 7 import parsers | walk, strip, match, list offenders                     | the pattern, the exceptions            | one rule engine (opp. 2)                            | walkers, strippers, 58 self-tests of regexes | low    |
| "South can't touch North's X"        | 10 module `access.spec.ts` (1,087 lines); 15 e2e tenancy/access files (1,527); ~105 test titles; 77 spec files using `south.`                                                                                             | valid arguments, another actor, a 404, nothing changed | portal rules (which site, which order) | statement check and replay (opp. 1)                 | most of these                                | medium |
| "Not in a tenant without the module" | the same test in the access specs, beside `module-gate.spec.ts`, which already derives it for every module remote                                                                                                         | the gate                                               | `mayRead()` for a module's type        | one loop over `accessRules`                         | ~10 tests                                    | low    |
| A tenant's rows as a value           | `tenantDump()` (`undo/round-trip.test-support.ts:17`), removal specs                                                                                                                                                      | derived from the schema                                | skipped tables                         | keep; use it in the replay                          | none                                         | none   |
| Migrate the schema                   | `drizzle/` and `cloudflare/migrations/`; most tests of `migrations.spec.ts` (959 lines) run per stream                                                                                                                    | 58 of 66 shared tags byte-identical                    | none left (opp. 4)                     | one stream                                          | 75 SQL files                                 | low    |
| Create business data                 | app operations; seeds (11,911 lines); `scripts/my24` (~4,500); in-app imports                                                                                                                                             | numbers, totals, status rules, log entries             | telemetry, imported history            | operations with a clock (opp. 5)                    | seed copies of hooks                         | medium |
| Where is this symbol?                | 334 `line={N}` in wiki pages, checked by `links.spec.ts`                                                                                                                                                                  | the identifier is already on the page                  | links to a whole file                  | resolve at build (opp. 3)                           | 334 numbers                                  | low    |
| One page in two languages            | 37+ page pairs; `twins.spec.ts` (655 lines) compares the skeletons                                                                                                                                                        | imports, components, links, code                       | prose                                  | one file and a catalogue (opp. 3)                   | the second skeleton                          | medium |
| A kind of document                   | define, remote, card, route, sweep in `daily.ts`, `src/mobile/files.json`; `documents.spec.ts` (201) checks all six                                                                                                       | scope and storage key                                  | the card's place                       | derive route, sweep and list from `defineDocuments` | 3 registrations per kind                     | low    |
| Reading the app's structure          | module generator (oxc), `theme-components.ts` (svelte), `wiki-app.ts` (snapshot, regex), `mobile-routes.ts`, `shadcnImports()` (regex, `vite.config.ts:39`), Vitest project choice (regex over specs)                     | parse files, list declarations                         | the output                             | one parsed source index (opp. 3)                    | five readers                                 | medium |
| Energy cost in cents                 | `costCents()` (`energy/model.ts:119`) and four copies (`[site]/+page.svelte:312`, `report/+page.svelte:52,196,231`)                                                                                                       | the formula                                            | none                                   | call it                                             | 4 copies                                     | none   |
| Deploy to Cloudflare in CI           | two ~60-line step lists in `ci.yml`                                                                                                                                                                                       | steps                                                  | names, secrets                         | a reusable workflow                                 | ~60 lines                                    | low    |
| One rule, told many times            | kit.md, spec header, helper comment, `CLAUDE.md`, `tenancy.md`, wiki ×2 (e.g. `recordActivity`: 3 docs, 4 guards, 10 wiki pages)                                                                                          | the rule and its helper                                | the reader                             | render from the rule (opp. 2)                       | the lists, not the prose                     | low    |

## 3. Major opportunities

**Order of work differs from rank:** do 4 first (small, certain). Then 1, which makes part of 2 unnecessary.

### 1. Check what the program does, not how it is spelled

**Observation [O].** The two rules `CLAUDE.md` puts first have no guard of their own: every statement on a
tenant table is scoped, and every mutation is logged. `hand-written.spec.ts` refuses some spellings of a
scope, not a missing one. My AST scan (`scope.mjs`) found:

- 780 selects, updates and deletes on 121 tenant tables. 682 name a scope in the statement. **98 get it
  through a variable or a builder**, which no text check can judge. I listed these 98; I did not audit them.
- 207 writes, 75 in a function that names no log call. Many are right: `assignManager()`
  (`src/lib/customers/server/managers.ts`) writes and returns `{ before, after }`, and its caller logs.

Meanwhile 448 of 542 remote functions (83%) are already called with valid arguments in harness specs, and
isolation is then written again by hand. 94 functions, 36 of them writes, are never named in a harness
call, and nothing says so. Examples: `addLocation`, `editLocation`, `deleteLocation`, all of
`energy/setup/setup.remote.ts`, `closePartnerYear`. The count is by name, and e2e may cover some.

**Root cause.** The guarantee is about behaviour (rows, transactions) and is checked in source.

**Design, part A: the statement check.** `logQuery` already throws over 100 parameters in every
environment. The same place can judge scope from the SQL.

```ts
logQuery: (query, params) => {
	checkParameters(query, params.length);
	if (!crossesTenants()) checkScope(query); // verdict cached per SQL text
	noteWrites(query); // tables written in this transaction
};

// Each alias of a tenant table is bound to `organization_id = ?`, or equated to a bound alias.
export function acrossTenants<T>(reason: string, work: () => T): T; // AsyncLocalStorage
tenantTable("energy_reading", columns, { log: false }); // telemetry says so once
```

Both transaction wrappers, just before the outermost commit: if a logged table was written and `activity`
was not, throw, naming the tables. `pendingCallbacks` already marks the outermost transaction in both.

**Prototype.** `sqlscope2.mjs` ran Drizzle's real SQL for seven shapes: scoped and bare selects, joins,
update, delete, and a relational `with`. It judged all seven correctly. My first version missed a bare join,
because an unqualified column matched the other table; the check must be per alias. It has not seen the
app's own queries.

**Design, part B: the replay.** In a separate mode of the harness project, `answer()` first replays each
call as the same role in another tenant. It then asserts that `tenantDump("org-north")` is unchanged and
that the answer holds none of North's unique values (customer names, serials). Then the original call runs.
Replaying _before_ matters: afterwards the record may be gone, and a 404 proves nothing. In this mode only
the replay's assertions count, since South's own rows and mail mocks move. A small registry spec lists
remote functions no spec calls.

**One change, before and after: a purchase note (`addPurchaseNote`).**

- _Before:_ the command; a South test by id; an access test; a case in the e2e tenancy file; a reviewer who
  checks scope and log by eye.
- _After:_ the command and one test of what it does. A forgotten `inTenant` fails that test with the
  statement; a forgotten log entry fails it at commit; the replay covers South.

**Least convenient cases.**

- _Partner companies_ (`partners/server/bridge.ts`) work in two tenants on purpose. They already enter the
  peer through `asSystem()`, so most statements are bound to one tenant. Lookups by share key take
  `acrossTenants("partner key", …)`.
- _Daily jobs, QR codes, push endpoints, sign-in:_ the same wrapper. better-auth's `member` and `invitation`
  carry an organization but are read by user, so their declaration opts them out.
- _`contract_equipment`_ has no `organization_id`. The check can't see it; it needs a parent rule, as
  `tenantDump()` already has (`round-trip.test-support.ts:40`).
- _`db.$client`_ bypasses the logger. That is one restricted import.

**What disappears.** The scope and logging regexes in `hand-written`, `records` and `tenant-tables`; the
`records.spec.ts` inventory of 44 files with about 60 counted exceptions; most of the 105 isolation titles.
Of 2,614 lines in access specs and tenancy e2e, I estimate 1,500 go [I]. Portal rules and one e2e page per
shell stay.

**Trade-offs.** It proves only what tests run, hence the list of uncalled functions. It checks that _a_
tenant is bound, not that it is the right one; comparing the parameter with `currentTenant()` is a second
step. Production should report first and throw later. The replay adds a CI job.

**Rejected.** A static scope rule: 98 statements defeat it. A tenant-bound `db` that adds the condition:
elegant, but it must rewrite joins, subqueries and raw `sql`, and it hides the scope from the reader. One
database per tenant: a product and hosting decision (partners, `/ops`), outside this slice.

**Confidence:** high for A in tests, medium for B. Raise it by running A in report-only mode over the harness
project once: the list of findings settles the number of exemptions.

### 2. Remove the need for a rule; put what is left in one engine

**Observation [O].** 56 guard files, 7,318 lines, about 111 summed seconds. They quote 288 project paths
that exist (exceptions, inventories and imports, so an upper bound on exceptions). Only
`domain-boundaries.spec.ts` uses an AST. 58 tests check that the regexes themselves work.

**Several are false guards: another spelling passes [O].**

| Guard                        | What passes                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------------- |
| `state-colours`              | Any palette except six; 56 literals in slate, teal, cyan, orange and others                       |
| `can-manage`                 | `canShare: isManager(…)` (`data-table/views.remote.ts:80`)                                        |
| `line-amounts`               | `Math.round(kwh * tariff * 100)`, copied four times in energy                                     |
| `hand-written` (scope)       | A three-part `and(eq(id), inTenant, …)`: `members.remote.ts:163`, `quotations/server/index.ts:47` |
| `hand-written` (404)         | The block form: `activity.remote.ts:139`                                                          |
| `domain-boundaries` (writes) | `insertRows()`, raw SQL, tables from `modules.gen.ts` (the last is a known gap)                   |
| `twins`                      | New English prose beside old Dutch                                                                |

**Root cause.** The wrong form is _available_. `vite.config.ts` auto-imports `Dialog` and `Table` everywhere,
then specs forbid them. Tailwind ships every palette, then a spec forbids six. `integer()` is a price and a
count.

**Design.** First remove the need:

- Auto-import only the kit. Raw `Dialog`, `AlertDialog` and `Table` need an explicit import, which one
  import rule allows in the kit.
- `--color-*: initial` in the theme, so a raw palette class produces nothing.
- `type Cents = number & { [cents]: true }`, from the money columns (about 23) and `lineAmount()`.
- The project's own `v`, without the parts `schema-helpers` refuses.
- `ReadonlyArray.includes` widened once, instead of `is-one-of`.
- The generator exports an opaque registry, instead of `load-contributions`.
- The portal layout owns the `h1`.

Then one engine for the rest:

```ts
export const noRawRootDialog = rule({
	id: "dialogs",
	use: "FormDialog or ConfirmDialog (#lib/components/form)",
	why: "The back button, focus and height are theirs.",
	files: "src/**/*.svelte",
	refuse: component("Dialog.Root", "AlertDialog.Root"), // AST query, or imports({ from, names })
	except: { "src/lib/components/form/form-dialog.svelte": "it is the dialog" },
	bad: [`<Dialog.Root />`],
	good: [`<FormDialog />`],
});
```

One spec parses once, runs all rules, tests each rule's `bad` and `good`, and fails on an exception that no
longer matches. `kit.md`'s list and the wiki's guard table render from the same declarations.
**Prototype:** `engine.mjs` parsed 1,930 files in 844 ms and ran 12 rules in 620 ms.

**Inventory and outcome.** Exceptions are my count per file; "—" means none.

| Spec                                                                                       | Refuses                                    | How             | Exc.                 | Outcome                           |
| ------------------------------------------------------------------------------------------ | ------------------------------------------ | --------------- | -------------------- | --------------------------------- |
| `camel-case`                                                                               | hand-made camelCase                        | regex           | —                    | drop                              |
| `can-manage`                                                                               | roles named `canManage`                    | regex           | 2                    | drop; role from the viewer        |
| `is-one-of`                                                                                | cast `.includes()`                         | regex           | —                    | type                              |
| `dialogs`                                                                                  | raw dialog roots                           | regex           | 1                    | import                            |
| `schema-helpers`                                                                           | raw valibot parts                          | regex           | 3                    | import                            |
| `state-colours`                                                                            | six palettes                               | regex           | 6                    | theme                             |
| `load-contributions`                                                                       | filtering the registry                     | regex           | —                    | opaque type                       |
| `line-amounts`                                                                             | quantity × price                           | regex           | —                    | `Cents`                           |
| `order-types`                                                                              | undeclared types                           | regex           | —                    | typed `createOrders`              |
| `portal-headings`                                                                          | not exactly one `h1`                       | regex           | —                    | layout                            |
| `documents`                                                                                | a missing registration                     | cross-check     | few                  | derived (opp. 3)                  |
| `records`                                                                                  | write without log, own clocks              | regex           | ~60                  | opp. 1                            |
| `tenant-tables`                                                                            | tables without tenant keys                 | regex           | 1–2                  | `tenantTable` the only maker      |
| `enum-badge-callers`, `submitted-callers`                                                  | hand-made badge or submit                  | regex           | 10, —                | narrower exports                  |
| `file-keys`, `undo/operations`, `restorable`                                               | a kind missing from a list                 | mixed           | 16, 13, —            | derived (opp. 3)                  |
| `line-writes`, `absence`, `rules`, `limits`                                                | source strings in modules                  | regex           | few                  | behaviour tests                   |
| `gates`, `terms`, `twins`, `mobile-remotes`                                                | drifted copies                             | mixed           | —                    | derived (opp. 3)                  |
| `choice-controls`, `command-toasts`, `lists`, `line-items`, `record-pages`, `shell-chrome` | copies of kit parts                        | regex           | 3, 2, 4, —, 0–1, ~10 | rule                              |
| `runed`, `mobile-webview`, `named-formats`, `print-pages`, `separators`                    | an API with a helper                       | regex           | 7, 3, —, —, —        | rule                              |
| `nameless-animations`, `one-await-per-derived`, `script-awaits`                            | framework pitfalls                         | regex, splitter | —, —, 1              | AST rule until fixed upstream     |
| `import-extensions`, `live-by-subject`, `domain-boundaries`, `modules/boundaries`          | wrong imports                              | regex, 1 AST    | —, 2, —, —           | import-graph rules                |
| `hand-written`, `remote-functions`, `engineer-scope`, `policy`, `shells`, `developers`     | server forms, ungated remotes, role checks | regex           | ~45, 1, 2, 4, 5, 5   | rules; their real unit tests stay |
| `server/access`, `db/parameters`                                                           | a type without a rule; a list over 100     | registry, regex | 21, —                | registry half stays               |
| `messages`, `links`, `coverage`, wiki `messages`                                           | missing texts, dead links                  | registry        | —                    | stay                              |

By file: **26 specs (2,350 lines) can go** through types, imports, the theme, derivation or opportunity 1;
**24 (3,579 lines) become rules**; **6 (1,389 lines) stay**. I estimate the 24 end near 900 lines plus an
engine of about 300, with their genuine unit tests kept apart [I].

**One change, before and after: "use `mailLink()` for links in mail".** _Before:_ the helper, a regex added
to `hand-written.spec.ts`, a "finds…" test, a line in kit.md, a header comment. _After:_ the helper and one
`rule({…})`.

**Least convenient case.** `script-awaits.spec.ts` (202 lines) splits statements by hand, because it needs
the order of awaits within a component's script. The AST gives statements in order, so its splitter goes and
its logic stays: a rule with a function, not a pattern. `record-pages`' layout-class check is weak in any
engine; I would drop it.

**Trade-offs.** Branding `Cents` touches many signatures. Rules in one place feel heavier than a small spec.

**Rejected.** _Oxlint JS plugins for everything_ (already loaded at `vite.config.ts:199`): good for editor
feedback on TypeScript, but its bundled guide doesn't mention Svelte templates, where many of these rules
look. I did not test it. _Keeping regexes in a shared helper:_ it removes walkers, not false guards.

**Confidence:** high for the engine, medium for the count of 26. Raise it by converting `dialogs`,
`state-colours` and `schema-helpers` first.

### 3. One source index; derive the copies

**Observation [O].**

- **11 generators read the app in their own way:** modules (oxc), Paraglide, `svelte-kit sync`, drizzle-kit
  ×2, better-auth, `wrangler types`, auto-import (regex), theme components (svelte), wiki app (snapshot and
  regex), wiki pages, mobile routes.
- **Line numbers.** Of 741 changes to wiki page files since 1 December, **327 (44%) changed nothing but line
  numbers**; 41 commits did only that. `links.spec.ts` already finds the identifier on that line.
- **Twins.** Each page's imports, components, links and code are written twice.
- **Hand-kept lists of facts the code has:** `src/mobile/files.json`, the sweeps in `daily.ts`, kinds in
  `deleted-list.ts`, `undo/operations.ts`, the wiki's `gates.ts` and `module-links.ts`.
- **25 of 5,841 messages are named nowhere** (`orders_detail_model`, `energy_last_month`, …; by name, not
  checked one by one). No guard or knip reports them.

**Root cause.** There is no shared answer to "what does this app contain?", so each consumer re-derives a
part or copies it.

**Design.** One build-time index, from the parser the module generator already has:

```ts
interface AppIndex {
	symbols: Map<string, { file: string; line: number }>;   // exported and top-level
	remotes: { file; name; kind; set: "forMembers" | … ; module?: ModuleId }[];
	records: { type; table; key; href; module?; removal?: boolean; documents?: string[] }[];
	modules: ModuleEntry[]; tables: TableEntry[]; messages: { key; usedIn: string[] }[];
}
```

`records` is the registry left open as finding 7 of the October review ("A record registry …"). I describe
only what tooling needs; its runtime half belongs to the module and write-path slices.

- **Wiki links:** `<SourceLink symbol="restoreRows" />`. The build fills in file and line; an unknown symbol
  fails it.
- **Wiki translation:** one page file, plus `<page>.nl.json` with Dutch per prose block, keyed by a hash of
  the English. A changed block without Dutch fails and names itself. The written reason against messages
  ("Paraglide isn't used for paragraphs: ~26,000 words as messages would turn every page into a component
  calling hundreds of messages") doesn't apply: blocks are replaced when the page is compiled.
- **Documents:** the route, the sweep and `files.json` come from `defineDocuments`.
- **Engine:** the rules of opportunity 2 query the same parsed files.

**How much of the wiki already reads the code?** Tables, module places and hooks, the module map, the order
lifecycle, themes and `UNDO_SECONDS` do. Gates, terms, table parts and module links are copies held by specs.
About 45,000 English words are prose and should stay prose.

**One change, before and after: rename and move `restoreRows()`.** _Before:_ the code, then `line={347}` in
`undo.md` and `undo.nl.md`, and every other number below it in that file. _After:_ the code and one
`symbol=` in one page.

**Least convenient cases.** _A page whose Dutch needs another structure_ (an extra sentence or a merged
paragraph): the block's Dutch may hold any Markdown, so only the block boundary is shared. _A symbol that
isn't unique_ (`load`, `query`): `symbol` takes an optional `path`. _`remotes.json`_ can't be derived: it
records what installed apps call, so it is history and must stay a file.

**What disappears.** 334 line numbers; 5,187 lines of Dutch pages become catalogues without skeletons;
`twins.spec.ts` (655 lines); three registrations per document kind; five separate readers.

**Trade-offs.** A catalogue is less pleasant to read than a Dutch page, so a rendered preview is needed.
Converting 37 pages is a scripted migration with a check by eye.

**Rejected.** One package with a full app model that everything imports at runtime: it would pull server code
into the client, and core would know its modules. Machine-translating at build: a product decision about
quality.

**Confidence:** high for symbols and documents, medium for the catalogue. Raise it by converting `undo.md`,
the most-changed page (33 commits).

### 4. One migration stream, one snapshot

**Observation [O].** The repository tracks 1,937,287 lines; **1,533,614 (79%) are drizzle-kit snapshots.** Of
66 migrations in both streams, 58 are byte-identical and 8 differ only in how foreign keys are switched off.
Production runs only `cloudflare/migrations`; development and tests run only `drizzle/`, except the specs
that run both.

**Root cause.** The plan says why: "**Two migration streams.** `drizzle/0007` uses libsql's `ALTER COLUMN`,
which SQLite lacks, and committed migrations aren't edited; so `cloudflare/migrations/` starts from a baseline
of the schema at `drizzle/0008`." That was right when a libsql database held real data. `ALTER COLUMN` is in
one file, from October. The project notes say libsql hosting is gone (README still names it), and
`migrations.spec.ts:44` already runs the Cloudflare stream through `@libsql/client`.

**Design.** Delete `drizzle/`; point both configs' `out` at `cloudflare/migrations`. After generating, keep
only the newest snapshot: drizzle-kit diffs against the last one (`preparePrevSnapshot`,
`node_modules/drizzle-kit/bin.cjs:19862`), and `migrations.spec.ts` and `scripts/wiki-app.ts` read only the
newest too.

**One change, before and after: add `purchase.note`.** _Before:_ 2 SQL files, 2 snapshots (about 33,000
lines), 2 journals, `migrations.js`. _After:_ 1 SQL file, 1 replaced snapshot, 1 journal, `migrations.js`.

**Least convenient cases.** _A developer's `local.db`_ has the old journal: `pnpm db:reset`, or one journal
row if its data matters. _The importer's specs_ name `drizzle` as a folder (`scripts/my24/import.spec.ts:325`,
`messy.spec.ts:107,139`): change the path. _Two parallel branches_ still conflict on the snapshot, as now; the
recipe (regenerate) gets shorter.

**What disappears.** 75 SQL files, about 1.52 million tracked lines, the doubled half of `migrations.spec.ts`.
More important: **tests then run the migrations production runs.** Git history keeps its size.

**Trade-offs.** Bringing up a new libsql host starts from the baseline, which works. An existing remote libsql
database would need the journal row; ask the owner whether one still exists.

**Rejected.** Squashing the Cloudflare stream too: production's journal needs it, for no gain.

**Confidence:** high. Raise it by running `db:generate` once on a branch with older snapshots deleted.

### 5. Seed through the app's own operations

**Observation [O].** 11,911 lines seed five tenants. They insert rows directly and repeat runtime rules.
`module-seed.ts` says: "What the module does at runtime through hooks … it does at seed time through
collectors". `invoices/server/seed.ts`: "Priced like `priceOrders()` does, and billed like invoicing does,
which the seed can't call". The log is written separately, with only the last 8 creations, completions and
departures. 29 commits touched seeds since 20 October. The My24 importer (about 4,500 lines) is a third writer.

**Root cause.** Operations read the clock and the request, so history could not be made through them. The
harness has since solved both: `as()` gives a request, and `src/tests/clock/clock.ts` moves time.

**Design.**

```ts
await scenario("north", async ({ at, as }) => {
	await at("-6w tue 09:00", () => as(planner, () => createOrders(tx, [draft])));
	await at("-5w wed 14:10", () => as(engineer, () => completeOrder(ref, work)));
});
```

Built once, stored as a database file keyed by a hash of schema and seeds, and shifted by whole weeks through
the typed `day()` and `moment()` columns.

**One change, before and after: a required column on `order`.** _Before:_ the operation, the core seed, two
large tenant seeds, the collectors. _After:_ the operation, and a scenario only if the default isn't enough.

**Least convenient case.** _SHLTR's roughly 2,000 past orders with known numbers._ Numbers contain a year, so a
shift over New Year breaks them, and running 2,000 full operations may take minutes instead of 2–3 seconds.
So: scenarios for the records people look at; bulk history stays rows, through one shared `historicOrders()`.
Sensor readings and dock events stay rows too. That is why I don't claim the seeds disappear.

**What disappears.** The seed-time collectors, the separate log, and repeated pricing. I estimate 2,000–3,000
lines [I]. The demo also gains a true history.

**Trade-offs.** A seed failure becomes an operation failure, which is useful but slower to debug. Mail and push
must be silenced.

**Rejected.** A committed database file as the only source: no reviewable diff, and stale at each migration.

**Confidence:** medium-low; the last to do. Raise it by converting purchasing's seed (92 lines) and timing it.

## 4. What is excellent and should survive

- **The server harness.** Real remote functions, real SQL, a fresh copy per file. It is why opportunity 1 is cheap.
- **`module-gate.spec.ts`.** Derived from the files, so a new module is covered on arrival. The model for the rest.
- **`tenantDump()` and `checkRemoval()`.** Generic from the schema; a new table joins by itself or fails loudly.
- **The parameter limit in `db`.** A production limit enforced in every environment. Opportunity 1 extends it.
- **An access rule per logged type**, checked against the registry, not the text.
- **The module generator.** Syntax-based, output not committed, rules checked at generation.
- **`TEST_NOW` and the weekly Dates workflow.** They test the dates that really broke.
- **E2e on a production build**, one database per lane.
- **Guard messages that name the helper.** Keep that in the engine.
- **Wiki widgets that import real code**, and notes for each patched dependency.

## 5. The radical question

**At the root, a rule would be a property of the program instead of a text about it.** Today a convention is
written as a helper, a doc line and a regex, and a fact as an original and its copies; specs keep them
together. From scratch:

1. The database layer refuses an unscoped statement or an unlogged change, in tests and in production.
2. The kit is the only thing in scope, so the wrong form needs a deliberate import.
3. A record is declared once. Its routes, removal, sweep, access test and wiki entry follow.
4. Demo data is the app's own history.
5. There is one database dialect.

**The problem that would be gone: "how do we stop people and agents from writing it by hand?"** Most of the
56 guards exist because the wrong form is available and silent. A few dozen real rules would remain, mostly
about imports and framework pitfalls.

## 6. Read and not read

**Read in full or large part:** the brief and the skill; `docs/agents/{tests,structure,i18n,kit,database,tenancy}.md`;
`docs/plans/{cloudflare,README,wiki,wiki-dutch}.md`; the start of `test-subject-imports.md`; the test-speed README;
the October review's status, verdict and finding 7; most guard specs; harness `setup`, `stand-ins`, `calls`;
`module-gate.spec.ts`; `db/{index,serialize,durable}.ts`; `remote-functions.ts`; `scripts/test.ts`; `knip.ts`;
`mutator.config.ts`; the wiki pages on guards and undo; parts of the generators, seeds, importer and `ci.yml`.

**Only counted or sampled:** most e2e and component tests, wiki prose, the bodies of the large tenant seeds, the
contents of `patches/`, `wiki-implementation.md`, most of `architecture-review.md`, the Tauri build.

**Not verified:** anything that needs a run. Durations come from a results file of 24 December. The statement
check ran on seven made-up queries, not the app's. The 98 indirectly scoped statements were not audited.

## 7. Bugs and security holes

None verified. Two leads, neither confirmed as a defect:

- The 98 tenant statements whose scope isn't visible in the statement (`scope.mjs` lists them).
- 36 writing remote functions that no harness spec names, among them `energy/setup/setup.remote.ts` and
  `closePartnerYear`.
