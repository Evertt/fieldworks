# Read path: how anything is read, by whom, and shown in four shells

Reviewed at `develop`, f29e6e3c. Read-only: no tests, servers or generators were run. "Observed" means I read the code or counted it with a command. "Inferred" is marked. Counts cover app code (no tests, seeds or wiki) unless stated.

## 1. How the slice really works

```
page / card / list                         another user's tab
  │ await getX(key)                              ▲ refresh()
  ▼                                              │ page's own `types: [...]` or {type,id}
gated set (who may call) ── asAdmitted ──►  ChangeFeed (one per tab)
  │                         viewer()             ▲ liveFeed + feedFor(): readable(), hears
  ▼                                              │
handler: own SQL (96) | one server call (104)    changes.ts (in-memory bus)
        | composition (75)                       ▲ afterCommit(announceChange)
  │ inTenant / visible(type) / audience scope    │
  ▼                                              │
SQLite ◄──────────── mutation + recordActivity(tx, subject)
```

- **Who**: the gate (`src/lib/server/remote-functions.ts:63-113`) decides who may call and records the audience; `viewer()` hands it to the access registry (`src/lib/server/access/rules.ts`), whose SQL condition per type _is_ the rule.
- **What**: units and work records have one reader with an audience policy (`src/lib/equipment/server/units.ts:43-50`, `src/lib/orders/server/work-record.ts:74-128`). Everything else is selected by hand per screen.
- **Lists**: `defineList()` (browser and server) plus `ListSql` (server) give URL, schema, filters, facets, groups, exports and bulk targets.
- **Fresh**: every logged change reaches every shell; each page then says by hand which types concern it.

Numbers: 542 remote functions, 275 of them queries (260 `query`, 10 `live`, 5 `batch`). Queries by audience: office 182, customer 33, engineer 22, managers 13, any role 10, other 15. 74 logged subject types (23 core, 51 in modules). 16 lists. `data-table` + `server/lists` + `server/access` = 12,175 lines.

### Three workflows, traced

1. **Orders list, then someone else changes a status.** `orders-table.svelte:51` → `getOrders` (`order-list.remote.ts:27`) → `planList(ordersSql(), input).answer(…)` → rows, count, groups, prices, tags, module columns. Elsewhere `transitionOrder()` → `recordActivity` (`lifecycle.ts:202`) → `afterCommit(announceChange)` (`activity/log.ts:161`) → `liveFeed` → `feedFor` filters with `readable()` (`live.ts:131-205`) → `refreshOnActivity` with `types: ["order", …follows]` (`orders-table.svelte:63-66`) → rows and facets again after 400 ms. Works. It works because this table's author remembered the module columns' `follows`; `equipment-table.svelte:72-75` did not.
2. **Failure halfway: an order is taken off an engineer who has it open.** The save logs `engineerId` before/after; `revokedBy()` (`log.ts:110-120`, orders only) names the engineer; after commit `feedFor` finds the order no longer readable, but tells this one person `ACCESS_REVOKED`; `followOrder()` (`(field)/my/[number]/follow-order.ts:18-41`) suppresses the refresh that would be a 404, shows a toast and leaves. If the transaction rolls back, nothing is announced (`afterCommit`). Very well done, and special-cased to one type.
3. **Edit conflict.** `getOrder` reads versions before the rows (`order.remote.ts:57-73`), so a change in between makes the form look older, never newer. On save `refuseIfChanged()` (`activity/version.ts:146`) compares inside the transaction and names who changed which fields. The office page meanwhile shows `<ChangedElsewhere>` instead of refreshing (`record-page.svelte:246`), a deliberate choice that any freshness redesign must keep.

## 2. Repeated solutions

| Underlying problem                                                   | Implementations                                                                                                                                                                                                                                                                                                                                                                                                                                                             | What they share                                                            | Differences that must stay                           | Share what, owned by                                     | What goes away                                                                                 | Risk                                                                      |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| **"What is a contract?"** Facts about a record type                  | noun, icon, href, fields (`activity.ts`); rule (`server/access.ts`); search (`server/search.ts`); number source (`server/contracts.ts:22`); removal's table, find, 404, subject (`server/saving.ts:115-126`); type literal (`saving.ts:90`, `contracts.remote.ts:54`); bulk label (`contracts.remote.ts:180`); key look-up (`contracts.remote.ts:52-58`); link (`ui/contract-link.svelte`); column (`list/columns.ts:99`); redirect strings (`contracts.remote.ts:156,166`) | type name, table, key column, label column, route, 404                     | the rule itself; what blocks a deletion              | `defineRecord` / `serveRecord` (opportunity 1)           | see there                                                                                      | medium                                                                    |
| Look a record up by its URL key, or 404                              | `lookupBy()` 3× (order, customer, unit); by hand elsewhere: contracts `:52`, quotations, shop orders (`parts-shop/server/orders.ts:189`), materials                                                                                                                                                                                                                                                                                                                         | tenant scope + key + message                                               | messages (about 68 distinct `*not_found*` messages)  | the record's `byKey()`                                   | most hand-written look-ups                                                                     | low                                                                       |
| Batch record read for page and hover card                            | `getOrder`, `getCustomer`, `getEquipment`, `getEngineer`: named ids → `versionsOf` → `findMany` → extras → `byKey` → closure                                                                                                                                                                                                                                                                                                                                                | the first two and last two steps, and their _order_ (versions before rows) | the extras                                           | `serveRecord().batch(keys, load)`                        | 4 copies of an order-sensitive recipe                                                          | low                                                                       |
| Id → name for the log                                                | 7 near-identical selects, `activity/feed.ts:77-116`                                                                                                                                                                                                                                                                                                                                                                                                                         | everything but table and column                                            | unit has two readings (serial; full title)           | record's `names`                                         | 6–7 selects                                                                                    | low                                                                       |
| "Which types do we know?" lists                                      | `watched.ts:6`, `undo/operation.ts:7`, `activity-sentence.svelte:52-67`, `undo.remote.ts:29-35`, `version.ts:50-53,60-72`, `log.ts:111`, `(planner)/search.svelte`                                                                                                                                                                                                                                                                                                          | the core four, repeated                                                    | order's parts count for its version                  | flags on the record                                      | 5 of the 7                                                                                     | low                                                                       |
| Links to records                                                     | 11 `*-link.svelte` for records (4 with hover card)                                                                                                                                                                                                                                                                                                                                                                                                                          | an anchor to the page by key                                               | core cards' previews                                 | `<RecordLink record key label>` with an optional preview | 7 module components                                                                            | low                                                                       |
| **Orders in brief** (number, status, customer, date)                 | 18 selects in 17 files (§3, opportunity 3)                                                                                                                                                                                                                                                                                                                                                                                                                                  | columns, customer and engineer joins, scope, first unit + count            | which columns an audience may see; order and limit   | `readOrders(scope, …)` in `orders/server`                | about 12 of the 18                                                                             | medium                                                                    |
| Customer's rule, written in the registry _and_ in the portal's query | quotations `server/index.ts:21` / `offers.ts:44`; shop orders `access.ts:16` / `client-shop.remote.ts:85,96`; checklists `access.ts:30-36` / `client-checklists.remote.ts:58-61`; energy `access.ts:36-41` / `client-energy.remote.ts:21`. Invoices **disagree**: registry says office only (`invoices/server/access.ts`), portal reads its own with a stricter rule (`mail.ts:63-73`)                                                                                      | the condition                                                              | narrowing (only sent, only done) stays at the caller | the registry; portals read `visible(type)`               | 5 second copies                                                                                | medium: this is security code, one type at a time with its isolation spec |
| Customer column of a list                                            | 8 lists, client half and SQL half                                                                                                                                                                                                                                                                                                                                                                                                                                           | link, code, grouping by code, search                                       | heading                                              | record's reference column (opportunity 4)                | 8 × ~15 lines, and the drift: contracts uses `TwoLineCell` without a card (`columns.ts:28-45`) | low                                                                       |
| Options of a record filter                                           | 9 `facetOptions()` query functions + `load`/`searchLabel` in the table                                                                                                                                                                                                                                                                                                                                                                                                      | everything                                                                 | unit filter counts through a join; "none"            | one `options` query per list                             | 9 → 6 functions, and the table's wiring                                                        | low                                                                       |
| Facets restate the group's SQL                                       | 8 `.facets({status: order.status})` beside `group` in `ListSql`                                                                                                                                                                                                                                                                                                                                                                                                             | the column                                                                 | computed states                                      | derive from `ListSql`                                    | 8 functions' bodies                                                                            | low                                                                       |
| "Refresh when it changes"                                            | 58 `refreshOnActivity`, 30 `refreshOnRecordChange`, 46 hand-written `types: [...]`, 26 `follows`/`watches`/`liveTypes`, 10 live queries                                                                                                                                                                                                                                                                                                                                     | the wish to be current                                                     | record pages warn, don't refresh                     | opportunity 2                                            | most of the 88 calls                                                                           | medium                                                                    |
| Per-shell twins of a thin query                                      | timeline 3, thread 2, bell 3×3, feeds 3, sites 2×3                                                                                                                                                                                                                                                                                                                                                                                                                          | one server function                                                        | the gate, on purpose                                 | leave                                                    | –                                                                                              | –                                                                         |

The last row is not a defect: see §3, opportunity 3, "rejected".

## 3. Major opportunities, ranked

### 1. A record type becomes one definition (`defineRecord` + `serveRecord`)

**Observed.** The type is known to about eleven mechanisms, and each asks for the same four facts again: its name, table, key column and page. Files that repeat at least one such fact about a type (literal, key column, route, 404, subject maker, look-up, link; found with one regex per type, so some legitimate column uses are included): order 241, customer 177, equipment 136, material 39, contract 22 (61 places). 97 hand-made `type: "x", id` literals in `.ts` files, beside the three subject makers that exist (`activity/page-subjects.ts`). 26 `resolve()` calls to the order's page, 17 to a unit's.

What adding a type cost, from the commits that added one (they also contain the feature itself, so this is an upper bound):

| Commit   | Type                         | Files | App | Tests | Wiki | Messages | Migration |
| -------- | ---------------------------- | ----- | --- | ----- | ---- | -------- | --------- |
| 09497303 | `loose_part`                 | 47    | 24  | 6     | 4    | 8        | 3         |
| 8db8fb43 | `order_purchase`             | 42    | 19  | 4     | 8    | 4        | 3         |
| cdb09053 | `location_document`          | 58    | 25  | 7     | 8    | 2        | 3         |
| 8ee54bab | `order_time`                 | 60    | 26  | 4     | 14   | 6        | 3         |
| 67edcd99 | `purchase_order`, `supplier` | 49    | 23  | 7     | 6    | 2        | 3         |

**Root cause.** Each mechanism (log, access, search, undo, versions, numbering, links) was built well and separately, each with its own registry keyed by the same string. The record itself has no home. Finding 7 of the October review asked for `records.customer.{href, keySchema, subject}` and is the one open item; that is the browser half of this.

**Design.** Two halves, because the browser may not see tables.

```ts
// src/lib/records/define.ts: a leaf. Imports types only, so no cycle through the manifests.
export const contractRecord = defineRecord("contract", {
  noun: m.contracts_activity_subject,
  icon: FileCheckIcon,
  label: "number",                                   // the column a subject is labelled by
  page: { route: "/(app)/(modules)/contracts/[number]", by: "label" },   // or "parent", or none
  notFound: (number) => m.contracts_not_found_number({ number }),
  restorable: true,
  fields: { … },                                     // as now in activity.ts
});
// derived: contractRecord.type, .href(key), .subject(row), .is(subject)

// src/modules/contracts/server/record.ts
export const contracts = serveRecord(contractRecord, {
  table: contract,
  read: { office: true },                            // rows() as today; change defaults as today
  numbers: contractNumberFormat,
  search: { list: contractsList, with: "customer" }, // what customersRecords() does now
});
// derived:
contracts.byKey(number, fields?)      // lookupBy + 404
contracts.batch(numbers, load)        // ids → versions → load → byKey, in the right order
contracts.rule / .source / .names(ids) / .searchSource
contracts.next(tx)                    // nextNumber
contracts.remove({ blockers, before })// defineRemoval without table, find, notFound, subject
contracts.save(tx, { values, before, version })  // saveAndLog without table, type, label
```

- **Three kinds, mirroring `rows` / `partOf` / `tenantWide`**: record, part, setting. A kind lacks what it cannot have: a setting has no `byKey` _in its type_, the way a denied column is absent from `UnitOf<A>`.
- **Modules** list records in `module.ts` (instead of `subjects`) and contribute one server map (instead of `accessRules` + `searchSources`).
- **Cycles.** The log's subjects import the manifests, which import the modules (`contracts/activity.ts:5` warns of it). `define.ts` therefore imports only types. The server half imports makers from `access/rules.ts`, never the access barrel (decision 2 of `docs/plans/permissions.md`).
- **Admission rule, to avoid a god object**: a fact belongs in the definition only if two or more _generic_ mechanisms need it. Detail queries, forms, columns and page layout never do.

**One real change, before and after: contracts get a hover card and a correct customer column.** Before: a preview component, a rewrite of `contract-link.svelte`, a batch version of `getContract` following the recipe, a branch in `activity-sentence.svelte`, and a hand-written column. After: `preview: () => import("./ui/preview.svelte")` on the record and `contracts.batch(…)` in the query; the log, the search and every list pick it up.

**What disappears.** 7 selects in `feed.ts`; the bodies of 9 search sources; 7 module link components; table/find/404/subject in 9 removals; the type and label in about 40 `saveAndLog` and 11 `bulkChange` calls; 5 hand-kept type lists; most of the 97 literals. Inferred: 600–900 lines net. The bigger gain is that forgetting one of the eleven becomes impossible or a type error. Page, form, list, messages, migration and wiki files stay: a new type still touches roughly 35–45 files, with perhaps 5–7 fewer of them about registration.

**Least convenient cases.**

- `order_type`: no row, a stable key, its name from an enum. A setting with `label: ({ id }) => label("orderType", id)` and `version: "log-only"`, which absorbs the special case at `version.ts:61-66`.
- `company`: id is the organization's. A setting with `id: () => currentTenant().organizationId`; absorbs `version.ts:69-70`.
- `order_line`: its subject id is the _material's_ (permissions decision 9). `serveRecord` accepts another id column as `rows()` does today. It gets no `byKey`. The oddity stays visible, not fixed.
- `saved_view`: own-or-shared rule, no page, personal ones unlogged. The rule is passed as is; nothing else is derived. Fits, and gains little.
- A unit: two readings of its name. `names: { equipment: serial, unit: title }`.

**Trade-offs.** One more concept, and a file every type must have. Generic types over drizzle tables can be slow or unreadable; keep `serveRecord` generic in the table only.

**Rejected.** Generating it all from the table: noun, rule and page are not in it. One server file for all types: core would import modules. Only finishing `{href, keySchema, subject}`: worthwhile as step one, but leaves the server's eight registries.

**Confidence: high** in the problem and the browser half; medium-high in the server half. Raise it by converting `contract`, `order_type` and `order_line` on a branch and looking at the types and `svelte-check` time.

### 2. The system knows what a query read, so pages stop saying when they are stale

**Observed.** 88 hand-written subscriptions, 46 of them with a hand-listed `types`. Lists of what a page depends on drift from what its query reads:

- `/engineers` follows `["engineer"]` (`routes/(app)/engineers/+page.svelte:10`) while `getEngineers` counts open orders (`engineers.remote.ts:33-52`).
- `/customers` follows `["customer"]` (`+page.svelte:10`) while `getCustomers` counts units and open orders (`customers.remote.ts:36-55`). An order's entries carry no customer as parent (`creation.ts:209`, `lifecycle.ts:202,316`), so nothing reaches it.
- `/contracts` follows `["contract"]` but shows customers' names. `equipment-table.svelte:74` ignores its module columns' `follows`.
- Six of 16 lists follow nothing: invoices, credit notes, maintenance due, condition units, partners, checklist assets.

The code already tries to fix this locally, four times: `follows` on module columns, `watches` in site summaries, `liveTypes` in the timeline, `types` everywhere else.

**Root cause.** The dependency is known exactly in one place, the SQL, and written down in another, the page.

**Design.** Collect it where it is known. The drizzle logger already sees every statement on both drivers (`db/index.ts:21-27`) and already attributes statements to a request through `AsyncLocalStorage` (`logs/counts.ts`).

```ts
// gated(): per query call
const { read, result } = tablesRead(() => handler(arg)); // table names in the SQL
readsOf.add("<file hash>/getEngineers", read); // union, in memory
// afterCommit: the tables the transaction wrote, collected by the same logger
// feed answer: { changes, outdated: ["<hash>/getEngineers", …] }   (after readable(), per audience)
// ChangeFeed: refresh the active ones, one 400 ms debounce, none while hidden
```

`activity`, sessions and "seen" marks are left out: nearly every write touches the first. The log's own pages opt in.

The client half exists: `swr-worker.ts:36-55` refreshes any active query by `<hash>/<name>` through Kit's `query_map`.

**Least convenient case: the office's record page with an open form.** `getOrder` must _not_ refresh there but must on the planner's page of the same query (`(planner)/planner/[number]/+page.svelte:38`). So the opt-out belongs to the consumer: `RecordPage` holds its query (`feed.hold(() => getOrder(number))`), and a held query's staleness becomes `<ChangedElsewhere>`. `followOrder()`'s revoked case also stays.

**Before and after.** Adding "open orders" to the engineers list: before, change the query and remember the page's `types`; after, change the query.

**What disappears.** Most of the 88 subscriptions, 46 `types`, 26 `follows`/`watches`/`liveTypes`, and the reason for many of the 120 `.refresh()` calls in commands (those remain as an optimization, not for correctness).

**Trade-offs.** Precision is per query function, not per record: a change to any order refreshes every open list that reads orders. On one Durable Object that costs; measure with `TIMING_LOGS`. It leans on two Kit internals. The memory is empty after a restart, so a reconnect must refresh what is active.

**Cheaper first step, worth doing regardless.** Keep the subscriptions, but let the server test harness record the tables a query read and fail when a page's `types` miss one. That finds every bug above with no runtime change.

**Rejected.** Drizzle's `queryMetadata.tables` (the durable driver drops it). Declaring `reads: [...]` by hand on each query (moves the list, keeps the drift). A live query per page (one stream per tab is a deliberate cost decision, `docs/plans/cloudflare.md`).

**Confidence: medium** for the runtime design, high for the guard. A two-day spike on `/engineers`, `/orders` and one record page would settle it.

### 3. Orders in brief get the reader that units and work records have

**Observed.** `readUnits(scope, where)` and `readWorkRecords(scope)` are the best read modules here: a branded scope, one audience table, and a denied key that is missing from the type. The most-shown thing in the app, a line about an order, has none. `number: order.number` appears in 18 list selects: `(field)/my/portal.remote.ts:46`, `(field)/my/places.remote.ts:27`, `(planner)/planner/planner.remote.ts:48`, `(customer)/portal/client.remote.ts:61`, `orders/server/earlier.ts:26`, `orders/list/order-list.remote.ts:34`, `orders/order.remote.ts:157`, `customers/detail/activity.remote.ts:30`, `customers/server/site-summary.ts:126`, `engineers/engineers.remote.ts:157`, `equipment/detail/service-history.remote.ts:24`, `equipment/locations/locations.remote.ts:80`, `contracts.remote.ts:87`, `contracts/coverage.remote.ts:86`, `(dashboard)/dashboard.remote.ts:104`, `materials/material.remote.ts:63,90`, `schedule/schedule.remote.ts:37`. Each re-adds units, photos, crew or prices by hand, and most have their own table or card markup.

**Design.**

```ts
const rows = await readOrders(await ordersFor("engineer"), {
	where: inList(order.status, engineerWorkStatuses),
	orderBy: [asc(order.scheduledFor)],
	limit: 50,
	with: { firstUnit: true, photos: true }, // each batched once, here
});
// audience table: customer sees reporter and rejection, not engineer's full name or prices;
// engineer no prices; office everything
```

Scopes come from `visible("order", "read", viewer)`, as `ordersOf()` does already (`work-record.ts:147`). In the same pass, portal queries of modules read `visible(type)` instead of restating the customer's rule (table in §2), and the invoice's customer rule moves into the registry.

**Audience as a dimension: the answer.** There are 55 non-office portal queries, and most have an office counterpart. One _read_ per record with a projection per audience: yes, and the two existing readers prove it. One _remote function_ for all audiences: no, for three real reasons.

1. A member who is also an engineer must get the engineer's view in the engineer portal. `timeline.remote.ts:1-5` says so. `forAnyRole` picks the stronger role, so it is right only where all audiences see the same (documents).
2. Installed apps call functions by file and name (`src/mobile/remotes.json`, 533 entries).
3. The shells' pages differ in task, not in decoration: the engineer's order page is a workflow, the customer's a status, the office's an editor.

The intentional differences of `docs/plans/work-record.md` Q7 stay in the audience table. That document's warning also holds: prices and tags do not go in it; they stay `enrich` steps.

**Least convenient case.** The orders list (`order-list.remote.ts:27-84`): its columns, joins and `where` belong to `ListSql`. It stays out; only its unit summary is shared. The schedule board and `coverage.remote.ts` select facts for computation, not display, and stay out too. That leaves about 12 of 18.

**What disappears.** About 12 selects and their enrichments (inferred 250–350 lines), five second copies of access rules.

**Confidence: high** for the reader, medium for how many call sites fit without options growing. If `with` passes five options, stop.

### 4. A list's remote file follows from its SQL

**Observed.** The engine is deep: one definition gives URL grammar, schema, columns, toolbar, saved views, exports and grouping. The seam around it leaks. To add a filterable, related column to a server list one edits: the definition, the client column, `ListSql`, the rows select, the facets query (which restates `group`, 8×), an options query (9×), the table's `filters` entry with `load` and `searchLabel`, and possibly `types`. To add a list: those, plus table memory, `refreshRequested` in commands, `undo.remote.ts:35`, bulk actions and a search source.

The better mechanism already exists for guests: a _module's_ column carries its `records` in its SQL, and one `getOrderModuleOptions(column)` serves them all (`order-list.remote.ts:129`).

**Design.**

```ts
// ListSql: a related column says which record it is
customer: reference(customers),                 // sort, filter, group, options from serveRecord
engineer: reference(engineers, { none: true }),
equipment: { ...reference(units), count: unitCounts },

const remote = listRemote(forMembers, ordersSql, selectOrders, { enrich });
export const getOrders = remote.rows;
export const getOrderFacets = remote.facets;    // every enum column's `group`
export const getOrderOptions = remote.options;  // { column, search, selected, where }
// client: column.record(customerRecord): link with card, code, grouping, search, sheet
```

The comment in `facet-options.ts:9-13` rejects one options query _for all lists_, because of the gate and the choice of SQL. One per list keeps both, and the column is checked against the definition. Kit reads a remote module's exports at run time (`vite/plugins/remote.js`), so `export const x = remote.rows` works; `mobile-remotes.spec.ts` matches that form too. Old option functions stay until installed apps are past them.

**Least convenient case.** Condition units and checklist assets, whose rows and states are computed: they keep their own `facets` and use only `reference()`. Browser-side lists (6) use only the column half.

**What disappears.** 8 hand-written customer columns, 8 facets bodies, 9 → 6 option functions with their wiring. Inferred: 200–300 lines. Depends on opportunity 1.

**Confidence: high.**

### Not an opportunity, but the answer to "layers"

104 of 275 queries only pass through to one server function; 96 hold their own SQL in the `*.remote.ts`; 75 compose. Writes have a rule (remote = gate and refresh, server = work); reads have none. The pass-throughs are not waste: the file is the gate and the public name. I would write one sentence into `docs/agents/kit.md`: _SQL used by one query stays in its remote file; the second user moves it to `server/`._ No mass move.

## 4. What is excellent

- **The access rule is SQL** (`access/rules.ts`). One condition answers "may this contact read order 12" and "which orders does the portal list". Deny by default, parts ask their parent.
- **Audience readers with branded scopes.** A property an audience may not see is absent from the type, so a leak is a compile error.
- **Gated sets** plus `viewer()` from the gate: a hybrid user is who the shell says.
- **One feed per tab**, filtered by the registry, with a 10-second window so a slow reader misses nothing (`live.ts:76-124`).
- **Versions from the log**, read before the rows; refusals that name who and what.
- **`planList`**: tenant scope inside every `where`, one filter plan for rows, counts, facets and bulk.
- **The hover card shares the page's batch query**: a hover then a click is one request.
- **Guard specs with reasons**: `access.spec.ts` lists each exception and why.

## 5. The radical question

Assume two primitives, a **record** and a **viewer**, and make every read "these records, as this viewer, in this shape". Then the page never needs to know what a type is called, where it lives, who may see it or when it has become stale. The given that turns out not to be given is that _a page is responsible for its own freshness and its own idea of a type_. Today each of 122 pages with queries carries a little of both. With opportunity 1 the record knows itself; with 2 the system knows what was read; what remains in a page is its task. I would not go further to a generic query language or generated pages: the four shells differ in task, and that difference is the product.

Order: guard spec from 2 (days, finds bugs now) → 1, browser half (closes finding 7) → 1, server half per type → 4 → 3 → spike for 2.

## 6. What I read, and didn't

**Read**: `server/access/*`, `server/auth/{session,customer,engineer}`, `server/{live,records,save,remote-functions}`, `server/activity/{log,feed,version}`, `server/lists/*`, `orders/server/{work-record,list-sql,lookup}`, `equipment/server/units`, search, undo's types, the orders list, all contracts files except tests, every portal and client remote of checklists, condition, automations, parts-shop, quotations, invoices; the four shells' unit, order, site and bell files; nine order-summary components. Plans: permissions, hover-cards, work-record; in part engineer-scope, table-query, record-filter-counts. The October review, from line 330.

**Skimmed or not read**: `orders/statistics`, `(ops)`, energy and partner-programme internals, `list-view.md` and `multi-word-search.md`, `docs/reviews/architecture-review.md`, `docs/agents/{modules,orders,tests}.md`, `data-table`'s rendering components, most tests. The count of modules' pages without refresh comes from a script, not from reading each.

## 7. Real bugs

All verified by reading, none by running. All minor.

1. **`/engineers` and `/customers` show stale open-order (and unit) counts** while open, when someone else changes an order or unit. References in opportunity 2.
2. **Six lists never follow others' changes**: `src/modules/invoices/routes/(app)/+page.svelte`, `…/credit-notes/+page.svelte`, and the `routes/(app)/+page.svelte` of partner-programme, checklists, maintenance and condition. No `refreshOn…` in those pages or their tables (grep: 0). If that is intended, nothing says so.
3. **`equipment-table.svelte:74`** ignores module columns' `follows`, which `orders-table.svelte:65` honours.
4. **The registry and the portal disagree about invoices**: `invoices/server/access.ts` gives customers nothing, while `invoices/server/mail.ts:63-73` lets a contact read those mailed to them. Not a leak (the portal's rule is the stricter kind), but anything generic that asks the registry, such as the customer's feed, will never mention an invoice.
5. `watched.ts:3-4` tells the reader to add a table to `watchRecordChanges`, which no longer exists in `src` (grep: only this comment names it).

No security hole found in this slice.
