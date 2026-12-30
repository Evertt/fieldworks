# Module system: architectural review (slice `module-system`)

Commit f29e6e3c, branch `develop`. Read only. Scripts used for the counts are in this folder:
`points.mjs` (extension-point inventory), `cochange.mjs` (git co-change), `sizes.mjs`, `wiring.mjs`,
`coredeps.mjs`, `foreign.mjs`; the full inventory is `points.txt`.

**The finding in one sentence.** The design treats "core must _work_ without a module" as "core must
not _know_ about a module". Only the first is a requirement (a tenant can switch it off). The second
is why the app has 75 extension points of which 45 have at most one contributor, why data providers
declare a dependency on their readers, and why core and modules are two parallel structures.

---

## 1. How the slice really works

**State and owners.** What a tenant has is rows in `organization_module`; `effectiveModules()`
(`src/lib/modules/graph.ts:28`) drops those whose `requires` aren't on; the result is
`tenant.modules`, on every request. Everything else is static: which modules exist, their graph and
their contributions are generated from the folders by `scripts/modules.ts`.

**Control flow.** Four ways in for a module's code, all filtered by `tenant.modules`:

1. _Hooks_: the owner calls `collect | collectNow | emit | vote | save` (`src/lib/server/extensions.ts`,
   153 lines without comments), which walks the 20 `server/index.ts` in registry order.
2. _Files_: `slots/`, `bulk-actions/`, `columns/` + `server/columns/`, `form-parts/`, `skeletons/`, listed in
   `*.gen.ts` and loaded per tenant by `loadContributions()`.
3. _Routes_: 82 `+` files in `src/modules/*/routes`, each with a generated twin in
   `src/routes/**/(modules)/<id>/` (96 generated files with the group layouts).
4. _Manifest_: subjects, verbs, nav, order types, portal tabs; in every tenant's bundle.

**Registry order** is Kahn's algorithm over `requires`, ties by id (`scripts/modules/graph.ts:12`). As
only 5 of 20 modules `require` anything, the order is in practice the alphabet.

**Decisions that shape it**, with the written reasons: "Core never imports a module"
(`docs/plans/feature-folders-and-plugins.md`, so that "deleting a module's folder breaks nothing else",
`boundaries.spec.ts:2`); one folder per module, so route stubs ("Generated stubs: Yes"); one generator
because "globs … give `string` ids … and routes need generating anyway"; extraction one domain at a time
because doing all at once "has to break every cycle before anything is switchable"
(`module-dependencies.md`, Goals).

### One order's completion through all the hooks (traced)

`completeJob()` (`src/lib/orders/server/field.ts:54`) → transaction → `transitionOrder({verb: "complete"})`
(`lifecycle.ts:169`) → `signOff()` → `writeDecision()` (`:200`, `:121`) → `saveOrderParts({kind: "decision"})` → `save(saving)`:

| Order | Module            | What it does at a completion                                                                                 |
| ----- | ----------------- | ------------------------------------------------------------------------------------------------------------ |
| 1     | automations       | queues `automation_run` rows; carried out in `afterCommit()`                                                 |
| 2     | checklists        | refuses while a checklist is a draft (`checklists.ts:280-328`)                                               |
| 3     | invoices          | nothing (only looks at `kind === "edit"`)                                                                    |
| 4     | materials         | stock follows the status (`lines.ts:355`)                                                                    |
| 5     | partner-programme | nothing (only looks at `"form" in change`)                                                                   |
| 6     | partners          | `sync()` → `report()` → `collect(partsUsed)` → _materials_ reads the lines → writes the other company's copy |

→ `recordActivity()` → optional signed mail, which does `collect(workOrderParts)` (checklists, materials) →
commit → automations' runs and mails → the feed tells the shells → cards refresh; and separately
`orderCommitted()` by hand (`portal.remote.ts:168`) → invoices refreshes one query.

_Interrupted between 4 and 6_: everything rolls back, also the queued runs, and `afterCommit()` callbacks
are dropped (`serialize.ts:67`). Good.

**The fragile part is step 4 before step 6.** Saving the order form with new material lines _and_ status
completed makes partners freeze the parts used in `partner_share.result`, kept from then on ("Preserve the signed
evidence", `partners/server/sync.ts:62`). It reads the new lines only because `"materials" < "partners"`.
Nothing declares that order. The one edge that is declared points the other way: materials `enhances`
partners (`materials/module.ts`), so ordering by the declared graph would make it _wrong_. Inferred from the
code, not run.

**The project wrote the costs down itself**, after materials became a module
(`docs/plans/module-dependencies-4-materials.md`, "Was it worth it?"): "Go-to-definition stops at the kernel", and
"Behaviour that core used to guarantee now depends on registration: if the materials module weren't contributing to
`orders.saving`, nothing would fail; stock just wouldn't move." What it predicted as the gain did come for
`orders.costs`: charges uses it as it is. For most other points the second user never came.

### Is "module" one concept?

Six roles share the word. They come apart here:

| Role             | Where it pulls away from the others                                                                                                                                                                                                            |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tenant's switch  | Records outlive it: `alsoOff` on a vote and a collector, verbs and subjects read "of all modules, not only the tenant's" (`activity/subjects.ts:102`). Charges has two switches: the module, and all rates zero (`charges/server/costs.ts:17`) |
| Code boundary    | 71% of the non-sweeping commits that touch a module also touch core code, 45% touch a second module (below)                                                                                                                                    |
| Bundle unit      | Real for components; not for the manifest (every tenant's bundle), tables, migrations or deploys (one of each)                                                                                                                                 |
| Route namespace  | Much of what a module shows is on others' pages: 56 slot files beside 76 pages of its own                                                                                                                                                      |
| Permission scope | Crosses with audience, so a module makes up to three sets (`moduleRemote(id, "engineer")`, …)                                                                                                                                                  |
| Demo data        | Pollutes the graph: contracts `enhances` materials "only for the seed" (`contracts/module.ts`)                                                                                                                                                 |

Core features with a switch: **schedule** (no records but a stop order; writes only through core's `orderPlan`;
19 of its 19 commits since 1 November touched core), **materials** (78%), **workforce** (core's availability depends on
its absences), **charges** (a settings row and a cost function, 170 lines), **partners** (91%).

### Co-change (measured)

Commits since 2026-11-01, merges excluded, only `src/` code without tests, wiki, messages and seeds:
157 touch a module; 11 of those touch six or more (sweeps) and are left out. Of the remaining 146:
**33 (23%) stay in one module, 103 (71%) also touch core, 65 (45%) touch a second module.** Over the whole
history: 24%, 67%, 47% of 377. Pairs that move together most: docks+energy 27, contracts+invoicing 27,
checklists+condition 26, contracts+materials 24, invoices+materials 16. Caveat: many commits are review
fixes that go through several modules on purpose, so this overstates coupling.

The other side, and it matters: **new modules land almost without touching core.** Outside its folder, in core `src/`
code (seeds included; no wiki, tests, generated or migrations), the first commit of quotations and of purchasing
touched 0 files, charges 2, workforce, transport and partners 3, trips 4; those that reach into the portals or orders
more: map 9, automations 13. And no module was ever deleted in 1,756 commits.

---

## 2. The inventory of extension points

75 points in 14 core and 8 module `extensions.ts` files; 152 contributions. 6 points have none, 39 exactly
one, so **45 of 75 (60%) have at most one**. Declarations (a record's points count as one) grew 16 → 62 between 15 October and today, with modules 5 → 20.
Full list with file, contributors and callers: `points.txt`.

| Kind                  | Points | ≤ 1 contributor     | Note                                                                       |
| --------------------- | ------ | ------------------- | -------------------------------------------------------------------------- |
| Collector, `fail`     | 12     | 9                   |                                                                            |
| Collector, `skip`     | 13     | 8                   |                                                                            |
| Collector `alsoOff`   | 1      | 0                   | `jobs.sweeps`                                                              |
| Immediate collector   | 5      | 1                   | None takes an input: 3 are declarations, 2 are SQL asked of a known module |
| Event                 | 1      | 1                   | `orders.committed`                                                         |
| Vote / vote `alsoOff` | 1 / 1  | 0                   | `undo.restoring`, `customers.removingSite`                                 |
| Save hook             | 5      | 4                   |                                                                            |
| Slot                  | 31     | 19 (6 of them none) | 15 come from 5 `defineRecordPoints()` calls                                |
| Form slot             | 1      | 0                   | materials, partner-programme                                               |
| List columns          | 3      | 2                   | each needs two files                                                       |
| Bulk table            | 1      | 1                   | invoices                                                                   |

**What the 39 hooks are really for.** This cuts across the kinds:

| Real purpose                           | Hooks                                                                                                                                                                                                                                                                                                                                    | n      |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| **Asking one known module a question** | `checklists.{components, componentScores, componentSearch, pointArticles}`, `condition.{articles, articleCheckpoints, checkpoints, fieldPoints, signals}`, `parts-shop.checkpoints`, `partners.parts`, `invoices.billableItems`, `customers.annualFees`, `engineers.{absences, reservations}`, `orders.findings`, `portal.visitSequence` | **17** |
| Declaring something about the module   | `access.rules`, `notifications.rules`, `search.sources`, `imports.spreadsheets`, `jobs.{daily, sweeps}`, `simulation.run`                                                                                                                                                                                                                | 7      |
| Adding to a shared result, all alike   | `orders.{costs, adjustPrices, tag, workOrderParts}`, `customers.siteSummary`, `equipment.{timeline, figures}`                                                                                                                                                                                                                            | 7      |
| Taking part in a change                | `orders.{created, saving, units, hoursChanged, committed}`, `checklists.completed`, `undo.restoring`, `customers.removingSite`                                                                                                                                                                                                           | 8      |

So the number of _kinds_ is wrong in both directions: "collector" covers three different needs, while "taking
part in a change" is spread over event, vote, vote-with-off and save hook.

**Points that exist for one pair.** Checklists and condition alone have 11 of the 15 points those two
modules own (7 one way, 4 the other). Further: parts-shop→checklists (2 slots), checklists→parts-shop, parts-shop→condition,
materials→condition, materials→partners, contracts→invoices, maintenance→contracts, docks→energy,
parts-shop→partner-programme, workforce→engineers, trips→engineers, schedule→portal, contracts→customers,
contracts→`adjustPrices`, automations→`created`, invoices→`committed`, partners→`hoursChanged`, checklists→`units`.

### The generator

1,627 lines without comments (2,239 with, plus 1,792 of specs).

| Artefact                                                                          | Needed because                                                     | Could be                                                                                                                  |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| 96 route stubs, 4 guards (`routes.ts`, `stubs.ts`: 293 lines)                     | Kit reads one routes folder; module pages live elsewhere by choice | Pages in `src/routes/**/(modules)/<id>/`; 4 hand-written `+layout.ts` (the guard already names no module)                 |
| `ids`, `manifests`, `hooks`, `modules` (tables), `module-seeds`, `module-schemas` | A literal `ModuleId`; plain Node                                   | One hand-written index per consumer: one line per module, typed, go-to-definition works. drizzle-kit takes a glob already |
| `pages.gen.ts`                                                                    | The core links to a module's pages                                 | Keep, or route ids in the manifest                                                                                        |
| `contributions`, `columns`, `form-parts`                                          | Prop types checked against the point; found by file name           | `import.meta.glob` once a contribution file names its point _in_ the file, which types it there                           |
| `skeletons.gen.ts` (`skeletons.ts` 53 lines, spec, ~25 lines of doc)              | Lazy skeletons                                                     | It has one entry (the schedule's). A lazy `import.meta.glob`                                                              |
| `labels.gen.ts` ×15, `pathPattern`                                                | Enum messages; inlang's list                                       | Keep: a real derivation                                                                                                   |

### How much of a small module is wiring

Lines without comments; wiring = `module.ts`, `remote-functions.ts`, `server/index.ts`, `api/extensions.ts`.

|            | Wiring     | Declarations (tables, subjects, settings) | Contributed files | Own logic and UI |
| ---------- | ---------- | ----------------------------------------- | ----------------- | ---------------- |
| charges    | 21 (14%)   | 38                                        | –                 | 94               |
| trips      | 56 (6%)    | 59                                        | –                 | 820              |
| map        | 22 (2%)    | 20                                        | 71                | 858              |
| purchasing | 30 (2%)    | 117                                       | –                 | 1,545            |
| all 20     | 1,165 (2%) | 3,306                                     | 3,016             | 47,631           |

**Wiring is not the problem.** Don't sell a redesign on lines saved here. The cost is in concepts
(`docs/agents/modules.md` is 8,347 words), in indirection when reading, and in what the inversion does to
correctness. Charges does name its four rates in seven places (schema, settings, activity, costs, page, seed, messages).

---

## 3. Repeated solutions

| Underlying problem                                       | Implementations                                                                                                                                                                                                                                                                                                                                                                                               | Shared / must stay different                     | Share instead (owner)                       | Goes away                                                | Risk                               |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------- | -------------------------------------------------------- | ---------------------------------- |
| **"Ask X if the tenant has it"**                         | 17 single-answer hooks (above); `modules.includes("checklists")` beside a hook that asks the same (`condition/components.remote.ts:72` and `:79`, `components.ts:128` and `:131`)                                                                                                                                                                                                                             | An optional call. Some may fail softly, some not | `optional(api)` (kernel)                    | 17 points, `enhances`, duplicate types                   | Consumer sees provider's API       |
| **Core's half + the modules' half of a registry**        | access `server/access/index.ts:42-45,124-125`; notifications `notifications.ts:69-70`; search `search.ts:96-97`; timeline `timeline.ts:450-451`; site figures `site-summary.ts:259`; daily `daily.ts:57-59`; imports `imports/server/index.ts:7-10`; subjects `subjects.ts:213,473`; verbs `subjects.ts:106-110`; nav `nav.ts:9`; labels `i18n/labels.ts:144`; tables `db/index.ts:8-25`; message list; seeds | One list; only the switch differs                | Core domains register like modules (kernel) | 14 merges, two ways to add each thing                    | Big move                           |
| **Two boundary systems**                                 | Barrels, `domain-boundaries.spec.ts` (395 lines); `api/`, `modules/boundaries.spec.ts` (366). `importsOf()` exists 3 times (also `remote-functions.spec.ts`)                                                                                                                                                                                                                                                  | "Import another domain only by its public files" | One rule, one spec                          | ~350 lines, one vocabulary                               | Low                                |
| **A card that may be empty, can be started, stays live** | Core: `OptionalCard` (`optional-card.ts`: `empty`, `add`, `follow`). Modules: a card in `detail.side/main` + a second component in `detail.add` with `<AddFirst>` (6 pairs), each repeating the query, the emptiness and the dialog                                                                                                                                                                           | Same contract                                    | One card contract (`RecordPage`)            | 6 files, 10 slots, `AddFirst`                            | Medium                             |
| **A contributed card follows its record**                | 10 of the 20 main/side cards call `refreshOnRecordChange()`, one follows its own feed, 9 don't (e.g. a unit's `inspections.svelte`, `coverage.svelte`, the order's `quotation.svelte`)                                                                                                                                                                                                                        |                                                  | The same card contract                      | ~7 lines per card, and the 9 omissions                   | Check whether the 9 are on purpose |
| **"An order changed"**                                   | `created`, `saving`, `units`, `hoursChanged`, `committed`                                                                                                                                                                                                                                                                                                                                                     | One change, its parts                            | One `orders.changing`                       | 4 points                                                 | Section 4.3                        |
| **Refusing in a save hook**                              | Answer problems (`materials/server/lines.ts:358` catches a `Refused` to return its problems, which `hooks.ts:64` throws as a `Refused` again) or throw (`partners/server/sync.ts:164`)                                                                                                                                                                                                                        |                                                  | Throw `Refused`                             | The `Problem` type parameter, `refusedWhole` conversions | Low                                |
| **"Would this delete take someone's records along?"**    | A vote that asks modules that are off (`customers.removingSite`); foreign keys + `refuseIfReferenced()`; `captureRows()` + Undo                                                                                                                                                                                                                                                                               |                                                  | `defineRemoval()`, as customers have        | A kind's option, `Voter.on`, two messages                | **Product decision**, 4.3          |

---

## 4. Major opportunities, ranked

### 4.1 Call what you need: `optional(api)` instead of answering your readers

**Observation.** `enhances` may import only `api/extensions.ts` and types (`boundaries.spec.ts:92-96`). So a module that wants
to _read_ another that may be off can't call it. It declares a hole, and the owner of the data fills it. The comments say
so: "The checklists module answers; without it, there are none" (`condition/api/extensions.ts:147`), six times over
in similar words. Consequences:

- **The arrow is backwards.** Checklists `enhances` condition and parts-shop in order to answer them; materials `enhances`
  condition and partners likewise. A data owner must be edited for each new reader. Checklists answers one question
  twice (`shopCheckpoints`, `unitCheckpoints`, `checklists/server/shop.ts`), against a `Checkpoint` type declared twice with
  the same four fields (`condition/api/extensions.ts:134`, `parts-shop/api/extensions.ts:8`).
- **The plurality is fiction.** `signals.find((s) => s.inspection)` (`status-sql.ts:90`) picks the one that knows. Core sums
  `annualFees` into a variable called `contracts` (`customers/server/budget.ts`).
- **Three facts become `[]`**: off, empty and failed. Condition therefore _also_ checks `modules.includes("checklists")`.
  And with `onError: "skip"`: if checklists fails while a component's dialog loads, `offered` is empty, the component shows no
  points (`components.remote.ts:88`), and saving stores none (`components.ts:128-143`). A read error becomes a lost link.
  (By reading; not reproduced.)

**Root cause.** "Works without" was enforced as "may not import". The plan's reason for collectors is that you can follow a
point's one caller "with 'go to definition', unlike a string-keyed event bus" (`feature-folders-and-plugins.md`). That is true of the
caller, not of the answer, and for 17 hooks the answer is what the reader wants.

**Design.** A module's server API is one value that can't be used without asking the switch:

```ts
// src/modules/checklists/api/server.ts      (a thunk, as generatedServerModules() is: cycles stay harmless)
export default defineApi("checklists", () => ({
	templatePoints,
	pointsForUnit,
	fieldPoint,
	inspectionSql,
	findingsOf,
}));

// kernel
interface Api<Id extends ModuleId, F> {
	readonly id: Id;
	readonly functions: () => F;
}
export function optional<F>(api: Api<ModuleId, F>): F | undefined; // undefined while the tenant has it off
export function required<F>(api: Api<ModuleId, F>): F; // for `requires`; throws if it's off
```

```svelte
<!-- energy/overview/door-card.svelte: ExtensionSlot's boundary and notice, a direct loader -->
<OptionalPart
	module="docks"
	load={() => import("#modules/docks/api/dock-state.svelte")}
	props={{ equipmentId }}
/>
```

**One change before and after**: "a component is checked by its unit's template points".

|                                               | Today                                                                                                                                                                                                                                                | Proposed                                                                                                      |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Files                                         | type and collector in `condition/api`, answer in `checklists/server/shop.ts` importing condition's type, `contribute()` in `checklists/server/index.ts`, `enhances` in `checklists/module.ts`, `collect(…).flat()` plus an `includes()` in condition | a function in checklists, listed in its api; `optional(checklists)?.pointsForUnit(unitId, kept)` in condition |
| Edits to the data's owner for the next reader | 3                                                                                                                                                                                                                                                    | 0                                                                                                             |
| Reading it                                    | point → find contributors by search                                                                                                                                                                                                                  | go to definition                                                                                              |
| Off / empty / failed                          | all `[]` at a `skip` point                                                                                                                                                                                                                           | `undefined` / `[]` / throws (a caller that can do without wraps it: `await leftOut(call, [])`)                |

**Least convenient case**: `condition.signals`, SQL from two modules inside a list's columns, built without awaiting.
`optional(checklists)?.inspectionSql()` and `optional(maintenance)?.nextDueSql()` are synchronous, so they go in as
they are, and `collectNow` loses its reason: its other users are declarations (4.2).
_Second case_: core asking a module (`engineers.absences`, `reservations`, `annualFees`, `findings`, `visitSequence`).
This needs core allowed to import an api through `optional()`; without that these five stay hooks and 12 go.

**Disappears**: 17 of 39 hooks, 6 module-owned slots and `contracts.detail.side`, `enhances` (never read at runtime: only the
generator, a spec and the wiki's map), most of 398 lines of module `extensions.ts`, one order dependency (partners would call
materials, so the arrow is right).

**The rule that replaces it**: _invert only when the owner treats every answer alike (adds, lists, lets any refuse).
If you want one fact, call who has it._

**Trade-offs.** Consumers name providers (they already do, in comments and in `includes()`). Tests that fake a point fake an api
instead. **Rejected**: letting `enhances` import `api/` freely, since a forgotten switch check would then be silent; merging
checklists and condition (13,500 lines; a tenant can have either). **Confidence: high** on the diagnosis and server design, medium for
core's five. What raises it: convert `condition` ↔ `checklists` ↔ `parts-shop` (10 points) as a trial.

**Test through the new interface**: with checklists off, `changeComponent()` keeps a component's points; with
`pointsForUnit` throwing, `getUnitComponents()` fails rather than answering none.

### 4.2 One kind of domain; the switch is a property

**Observation.** Core is an unregistered module. Fourteen registries have a hand-written core half and a contributed half
(section 3). The same things are in different places: tables (`server/db/schema/orders.ts` / `server/schema.ts`), subjects
(`subjects.ts:213` / `activity.ts`), messages, tests, public files (barrels / `api/`), pages (real / stubs). `alwaysOn`, made
for exactly this, is in the graph, generator, settings page and a dozen specs, and **no module uses it**. Turning a core feature into a
module was a project each time (materials: a 40 KB plan), because it changed structure, not only its switch.

**Design.** `src/domains/<id>/` for all 24, one shape. The kernel (`lib/server`, `components`, …) stays outside.

```ts
export default defineDomain({ id: "orders", … });                               // always on
export default defineDomain({ id: "materials", switch: { label, description }, requires: [] });

export default defineServerDomain("docks", {          // the seven "declaring" hooks become fields
	access, notifications: dockRules, search: [], daily: runDocksDaily, sweeps: [], simulation: docksSimulation,
	contributes: [contribute(timeline, …)],            // the seven shared results
	takesPartIn: [onChange(orderChanging, …)],         // changes
});
```

Import rule, one spec: _an always-on domain's api is free to import; a switchable one's only with `requires` or through
`optional()`._

**This answers the written objection.** The plan rejected "turning every domain into a module at once" as "one huge
refactor that has to break every cycle before anything is switchable". That holds only if every import is a `requires`. Orders,
customers, equipment and engineers import each other in ten directions, but in only 63 import lines
(`coredeps.mjs`), and between always-on domains a cycle through apis is as harmless as today's between barrels. Nothing has
to be broken; making one switchable later means dealing with _its_ importers.

**Pages**: put module pages in `src/routes/(app)/(modules)/<id>/`, as core's are. The project's own argument against wrappers for
core is "every page would lose `./$types`, the route tree would exist twice, and every page would be one extra hop away. The
only gain would be a different folder name." That is the price now paid 82 times. The six server endpoints then write
`guarded("invoices", …)` by hand, and `module-gate.spec.ts` already calls every one of them for a tenant without the
module, whoever wrote the guard. What is lost: one folder per module. This part can be decided separately.

**Before and after: materials becomes switchable.** Then: tables, messages, tests, pages, subjects, access, search and seeds moved, and
extension points were invented. Under this design: add `switch`, then follow the spec's list of importers and decide for each
between `requires` and `optional()`.

**Least convenient case**: `invoiced`, an order status only invoices gives, with its verbs in core's transition table
(`lifecycle.ts:169`). It stays there: orders owns its state machine and may know that invoicing exists. The documented "accepted leak"
stops being a leak.

**Disappears**: 14 merges, 7 hooks (as fields), immediate collectors, one of two boundary specs, barrels against `api/`,
`alwaysOn`; with the pages, `routes.ts` and `stubs.ts` (293 lines, 307 of specs), 96 generated files and
`RouteParams<…>` in 78 files.

**Trade-offs.** A move of the 20 modules and four core domains (25,000 lines) with other branches open; remote function ids hash the file path, so **installed mobile
apps break** unless old ids are served (`src/mobile/remotes.json`). That argues for doing the _registration_ first, in place, and the
move later or never. **Confidence**: high that one registration is right, medium on moving files, medium on pages.

### 4.3 An order's change is one thing

**Observation.** Five points say "an order changed", and each writer has to remember the right ones.

- `orders.committed`: 18 calls by hand, one contributor, which refreshes `getOrderInvoice`
  (`invoices/server/index.ts:21`). The card already refreshes itself (`slots/orders.detail.side/invoice.svelte:22-25`). The doc says the
  caller "still emits `orders.committed`" (`docs/agents/orders.md:40`), but the most used paths don't: `setOrderStatus`
  (`order-status.remote.ts`), the bulk status, the schedule's planning. Nobody noticed, because the feed does the work.
- `hoursChanged` was added for partners (df080453) because hours can change after completion, `created` for
  automations (4547babd), `units` for checklists.
- `saving` is asked for six kinds of change, and each contributor starts by filtering.

**Design.** One point with what changed, asked by the one writer:

```ts
export const changing = defineChange<{
	tx: Transaction;
	order: { id: number; number: string };
	cause: "create" | "form" | "decision" | "undo" | "restore" | "delete" | "time";
	before?: OrderFacts & { customerId: number };
	after?: OrderFacts & { customerId: number; hours: number };
	units: { added: readonly number[]; removed: readonly number[] };
	form?: OrderFormParts;
}>("orders.changing"); // refuse by throwing Refused; order: requires, then the apis they call
```

**Least convenient case**: checklists needs new units in and removed ones still there (`units.ts:172`), before the order's status
is judged. So the writer keeps an inner moment: units in → `changing` → units out → log. `createOrders()` followed by the form's
parts makes two calls today; the form's create has to pass its parts to `createOrders()` for there to be one. That is the part to
prototype.

**Also**: `committed` can be deleted _now_, on its own; the price is that the invoice card in the user's own tab waits for the feed (one more round trip), as it already does after a status change. **Product decision**: `customers.removingSite` asks modules that are off
because a site's docks "would go … unlogged". Deleting the whole _customer_ takes the same docks along today without asking, with
their rows kept aside for Undo (`removals.spec.ts:137`). Making a site's removal a `defineRemoval()` too would remove the vote,
its `alsoOff` and both "switched off" messages, but a site with docks could then be deleted (and undone).

**Disappears**: 4 points, the event kind, 18 calls, both ways of refusing. **Confidence**: high for `committed`; medium for the
single point (the orders slice should judge it).

### 4.4 One card contract for a record's page

**Observation.** Core's order page builds six `cards` with `empty`, `add` and `follow`, and asks their queries itself
(`orders/[number]/+page.svelte:58-68`). A module does the same with two components in two slots, by hand (section 3). Order on the
page is the alphabet of module ids: on an order's side column automations, checklists, contracts, invoices, materials, quotations;
nobody chose it ("slot options (order, …)" is listed as not built). Site figures did get a `place`.

**Design.** A contributed file is a value that owns loading, emptiness and liveness:

```ts
// src/modules/maintenance/cards/plans.ts
export default recordCard(equipmentPoints.cards, {
	column: "side",
	place: 30,
	load: ({ serialNumber }) => getUnitPlans(serialNumber), // RecordPage follows the record and refreshes it
	empty: (data) => !data.plans.length,
	add: { label: m.maintenance_add_first, icon: CalendarSyncIcon },
	card: PlansCard, // gets { data, ...props }
});
```

Core's own cards use the same call, so the page stops asking six queries to know which cards are empty.

**Least convenient case**: partners' card (228 lines) also follows `partnership`; docks' "Add" is for managers only.
So `follow?: ChangeType[]` and `add` may be a function of the data (the query answers whether the viewer may).

**Disappears**: 15 record slots → 5 points, 6 `detail.add` components, `AddFirst`, ~7 lines of plumbing in 10 cards, and 9 cards that
don't follow their record. As the file names its point, it's typed where it's written, and `import.meta.glob` can replace the
generated list. **Rejected**: the page importing every card by name. It reads better, but slots with 3–8 contributors (order side,
unit side) are real open sets, and adding a module without touching core pages works well today. **Confidence**: medium-high; Svelte's
async `$derived` problems noted in `extension-slot.svelte` need a trial.

### 4.5 Boundaries the resolver enforces

`"#modules/*": "./src/modules/*"` makes every private file importable, and specs with regular expressions refuse it after the fact.
Mapping only public folders (`"#checklists/*": "./src/modules/checklists/api/*"`, one line per domain) makes a private import
fail to resolve, in the editor too. Left for one small lint: no relative import leaves its domain. Tests and scripts import private
files, so they need a second map or relative paths, and pages must be inside the domain or import its api.

`foreignWrites` can't see everything it guards: it matches `.insert(x)`, `.update(x)`, `.delete(x)` (134 in modules) but not
`insertRows(tx, x)`, `saveAndLog(tx, x)`, `deleteAndLog(x)` (70 there). None of the 70 breaks the rule today (`foreign.mjs`).
Cheapest fix: add those names. Structural fix: `tenantTable()` brands a table writable, and what an api re-exports loses the brand,
if drizzle's types bear it. **Confidence**: high for the map, low for the brand.

---

## 5. The three designs compared

For a module with a table, a list, a page, a card on the order page and an effect on completing an order. My count, from purchasing's
list and automations' order parts; without tests and the two wiki pages.

|                               | A. Today                                                          | B. Feature folder + flag, direct imports                                                       | C. One kind of domain (4.1–4.4)                             |
| ----------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Files to write                | 20                                                                | 16                                                                                             | 19 (18 without the add component)                           |
| Edits in shared files         | 0                                                                 | ~9: flags and nav, subjects, access, tables, search, messages, seeds, order page, order change | 1 (the index), 0 if that stays generated                    |
| Generated files               | 2 stubs, lines in 9 registries                                    | 0                                                                                              | labels and messages only                                    |
| Ways to contribute to know    | 8 kinds (11 with their options), stubs, `RouteParams`, `enhances` | none: call it                                                                                  | 4: declare, contribute, take part, `optional()`             |
| A forgotten switch            | 404 by gate; hooks filtered                                       | **silent**: every caller must check                                                            | 404 by gate; type error, as `optional()` may be `undefined` |
| Reading the order page        | its cards aren't on it                                            | all there                                                                                      | its cards aren't on it, but placed on purpose               |
| Core feature becomes optional | a project                                                         | add checks everywhere                                                                          | add `switch`, follow the spec                               |

B is the simplest to read and right for a product with few flags. It loses here on the forgotten switch, with 20 modules times 4
audiences, and on parallel agents all editing the same nine files. **C is my recommendation**; the file count barely moves, the
concepts and the direction of dependencies do.

After C, 75 points become about 30 (10 hooks, 15 slots, 5 others) and 7 fields.

---

## 6. What is excellent and should survive

- **The switch is enforced in one place per entry.** `moduleRemote()` gates before the handler, and `module-gate.spec.ts` proves it
  for every remote function and route by glob. This is why the boundaries can be relaxed safely.
- **A new module lands without editing core** (quotations: 0 core files). Keep it for sets that are really open.
- **The kernel is small and strict**: typed points, declared failure policy, one caller per point, an owner that's off dispatches nothing.
- **A failing contribution can't take the page down** (`extension-slot.svelte`). `optional` parts must keep that boundary.
- **Save hooks in the owner's transaction, `afterCommit()` dropped on rollback.** Partial states can't be seen.
- **Read tables, write through services**, and foreign keys only along `requires`.
- **Form parts typed end to end**, and the refusal of a form that showed other parts than the tenant has.
- **`defineTenantSettings()` and `<ModuleSettingsPage>`**: charges is a whole feature in 170 lines.
- **Data stays when a module goes off**, and the log keeps reading.

---

## 7. The radical question

From scratch there would be **domains, not modules**. A domain owns records and the rules about them. It is always there in the code; a
tenant may or may not have it. The switch is asked at two doors only: the gate (someone from outside) and `optional()` (another
domain). Everything would be allowed to _name_ everything; nothing could _use_ an optional thing without handling its absence, because
the type says so.

The problem that would be gone is **"how does core cooperate with something it isn't allowed to know?"** Extension points as the
default answer, `enhances`, `alsoOff`, immediate collectors, duplicated types, `extensions.ts` in 22 places and the alphabetical
order of effects all exist to answer it. It's the right question for a plugin platform with third-party authors. Here one repository
is deployed as a whole, and no module was ever removed.

**If only one thing is done**: 4.1. It needs no move, can go pair by pair, removes up to 17 of the 39 hooks, and turns the arrows round.
**Order**: delete `committed` → `optional()` on condition/checklists/parts-shop → the seven declarations as fields, core
registering the same way → card contract → `orders.changing` → pages and folders last, or never.

---

## 8. Coverage

**Read in full or nearly**: `docs/agents/{modules,structure}.md`; `scripts/modules.ts`, `shared`, `find`, `generate`, `registries`, `graph`;
`src/lib/extensions/*`, `src/lib/server/extensions.ts`, `src/lib/modules/{graph,manifests,define,ids,nav,route-guard}.ts`,
`src/lib/server/modules/{hooks,settings}.ts`, the settings page component; all generated registries; every module's `module.ts` and
`server/index.ts`; the three large module `extensions.ts`, orders', customers', engineers', portal's; charges completely; the
four hooks of an order's change and their six contributors; both boundary specs (domain's first half), `module-gate.spec.ts`;
`feature-folders-and-plugins.md` (steps 4–8 of its migration skimmed), `module-dependencies.md`, `module-form-schemas.md`,
`hide-unavailable-modules.md`.

**Partly**: `scripts/modules/{extensions,stubs,labels,check}.ts` (heads and tables), `module-dependencies-4-materials.md` (its
summary and assessment), `-3-schedule.md` (its decisions), `-1-machinery.md` (its header and review focus), trips, map and purchasing (file lists, one or two files each).
**Not**: `integrations.ts`; the integrations token card; `scripts/modules/*.spec.ts` beyond their size; energy's, docks',
transport's and the partner programme's own logic. Nothing was run. CodeGraph's server dropped out early, so I used grep and
scripts; the inventory is regex-based and was checked by eye against the generated registries and the `server/index.ts` files.

**Traced**: an order's completion (with a failure between steps); saving a unit's component across condition, checklists, materials and
the parts shop; the invoice card from a status change to a colleague's screen.

---

## 9. Possible bugs met on the way (by reading, not reproduced)

1. **A failed read can clear a component's checklist points.** `condition.checkpoints` is `skip`: if checklists throws while the
   component dialog loads, `getUnitComponents` answers no `checkpointIds` (`src/modules/condition/components.remote.ts:88`), and saving
   stores none (`src/modules/condition/server/components.ts:128-143`). Needs an error in between, so rare.
2. **Partners' signed parts depend on the alphabet** (section 1). Correct today; breaks silently if either module is renamed or
   given a `requires`.
3. **Nine contributed cards don't refresh when a colleague changes the record** (section 3). May be on purpose for some.

No security hole found in this slice.
