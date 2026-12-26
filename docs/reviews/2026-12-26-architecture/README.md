# Architectural review, 26 December 2026

The whole codebase at `f29e6e3c` on `develop`. The question was not "what should be cleaned up?" but
"if you rebuilt this today, knowing what you know now, what would be different at the root?"

Nine reviewers each read one slice and traced its workflows from the button to the database and to
another user's screen. The coordinator read the core machinery, checked the main claims in the code,
re-ran the two prototypes, and tested on Cloudflare's own runtime (`workerd`) what they rest on. No
app code was changed.

| Slice                                              | Detailed report                                    |
| -------------------------------------------------- | -------------------------------------------------- |
| Database, tenancy, auth, Cloudflare                | [slices/data-tenancy.md](slices/data-tenancy.md)   |
| Every mutation, the activity log, undo             | [slices/write-path.md](slices/write-path.md)       |
| Queries, access, lists, the four shells            | [slices/read-path.md](slices/read-path.md)         |
| The module system                                  | [slices/module-system.md](slices/module-system.md) |
| Money, stock, documents                            | [slices/commerce.md](slices/commerce.md)           |
| Equipment, checklists, condition, energy, docks    | [slices/assets.md](slices/assets.md)               |
| Orders, planning, the planner and engineer portals | [slices/planning.md](slices/planning.md)           |
| Components, forms, mobile, service worker          | [slices/ui-client.md](slices/ui-client.md)         |
| Guard specs, tests, seeds, generators, docs        | [slices/engineering.md](slices/engineering.md)     |

This document is the synthesis. The slices hold the evidence, the full inventories, the rejected
alternatives and the hard cases. Scripts that they name were scratch files and are gone, except the two
prototypes, which are in the appendices of `data-tenancy.md` and `write-path.md`.

**How sure is what.** _Observed_ statements have a `path:line` in the slice or here. Line savings are
estimates unless they say "counted". Bugs (section H) were found by reading, not by running the app.

**Read next to [the joint recommendation](joint-recommendation.md).** Astra reviewed this report afterwards and tried to break
its ideas. What proved wrong is corrected below and marked "Corrected"; where the plan changed, the joint recommendation
counts: Undo from recorded rows (D2), freshness derived at run time (D3) and "anything may import anything" (D7) lost their
place, and the tenant handle (D1) passed [a much harder test](slices/tenant-handle-experiment.md).

---

## A. Executive assessment

### In one paragraph

This is an unusually disciplined codebase. It finds a good primitive for almost every recurring
problem, documents it, and guards it. Its weakness is the other side of that strength: **the system
knows many things that it makes each author repeat.** The database connection knows whose data it
serves, and yet about 1,240 calls say so. The transaction knows which rows it changed, and yet about
200 log calls describe it, five operations write their own way back, and 45 lists name what a page
depends on. Those descriptions are then kept right by 56 guard files that mostly read source text.
The largest simplification available is to let the database handle own what it already knows. The
second is in the domain: an order is one row that must be a request, a plan, a visit, a price and a
billing state at once, and most of December's difficult work was working around that.

### Design philosophy

_One idiomatic way per recurring problem, found by convention, enforced by a spec._ Around it: gated
sets for every remote function, a log that everything else derives from, modules that core doesn't know,
one Durable Object that answers every request next to its SQLite.

### Greatest strengths

1. **Guarantees at the edge.** A remote function can't be made without a gate, and `module-gate.spec.ts`
   proves the module switch for every one of them by itself.
2. **Rules that are SQL.** An access rule is one condition that answers both "may I read this?" and
   "which ones?" (`src/lib/server/access/rules.ts`).
3. **Changes are atomic and honest.** A module's refusal rolls everything back and lands on the right
   field; nobody hears of a change that didn't happen (`afterCommit()`).
4. **Asking the schema instead of the developer.** `captureRows()` follows foreign keys, so nine
   removals got Undo and 30 days of recovery without code of their own.
5. **Tables of rules** where they matter most: `orderTransitions`, the audiences of `readWorkRecord()`.

### Deepest structural weaknesses

1. **Context that is known once is rebuilt at every use**: whose data, what changed, what was read, which
   clock, which engine.
2. **The order is the wrong centre for what is planned, done and billed.** It is the right centre for
   what the customer asked.
3. **An amount never becomes a fact.** An invoiced order is priced again on every read, from today's rates.
4. **A record type has no home.** About eleven mechanisms each ask again for its name, table, key and page.
5. **"Core must work without a module" was enforced as "core may not know a module".** Only the first is
   a requirement. The second produced 75 extension points, 45 of them with at most one contributor.

### Five decisions to change if rebuilding today

| #   | Today                                                | Instead                                                                                          | Section |
| --- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------- |
| 1   | Tenancy is a property of each query                  | It is a property of the database handle                                                          | D1      |
| 2   | Each mutation describes itself                       | The transaction remembers what it changed; the author adds only what a machine can't know        | D2, D3  |
| 3   | An order is one engineer going once, with one status | An order has visits; its status follows from what happened; billing is separate                  | D4      |
| 4   | A price is a function of today's settings            | A price is an estimate until the work is done, then it is posted                                 | D5      |
| 5   | Core and modules are two structures                  | Domains, some with a switch; an optional one is called through a type that says it may be absent | D7, D8  |

**If only one: number 1 and 2 are one change, the database handle.** See the final section.

---

## B. The current architecture

### What it is

About 160,000 lines of TypeScript and Svelte (kernel and core domains 76k, modules 74k, routes 15k),
117,000 of tests, 12,000 of seeds, 130 tables, 20 modules, 542 remote functions, 74 logged record types,
four shells (office, planner, engineer, customer) plus a mobile app that bundles their pages.

```mermaid
flowchart TB
  subgraph Browser["Browser and app: four shells"]
    P[Page or card] -->|await getX| Q[Query cache]
    F[Form] --> R1
    CF[Change feed, one per tab] -->|"each page's own list of types"| Q
  end
  subgraph DO["One Durable Object, all tenants"]
    R1[Gated remote function] --> S[Service in server/]
    S --> T[db.transaction]
    T --> W["rows, each statement scoped by hand"]
    T --> H["orders.saving and 38 more hooks: modules"]
    T --> A["recordActivity(before, after)"]
    A -->|afterCommit| B[Change bus, in memory]
    A --> V[Edit versions]
    A --> N[Bells and push: rules in SQL]
    A --> U[Can it be undone?]
    T --> M[Mail, automations after commit]
    B --> CF
    R1 --> AR[Access registry]
  end
  W --> DB[(SQLite: every tenant + auth)]
  A --> DB
```

### Who owns what

| State                      | Owner                                                         | Remark                                                                     |
| -------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Business rows              | SQLite                                                        | One autoincrement for all tenants, so an id says nothing about whose it is |
| What happened              | `activity`                                                    | Four jobs: audit trail, change feed, edit version, source of notifications |
| Way back                   | `undo_step` (hand-made state) or `deletion_row` (copied rows) | Two representations of "as it was", next to the log's `before`             |
| Who is working             | `event.locals`, `runs`, `admitted`, time zone, locale         | Five stores with precedence rules                                          |
| An order's price           | nowhere: `priceOrders()` computes it                          | Copied onto invoice lines, then reconciled                                 |
| Stock                      | `stock_movement`, a ledger, with a cached sum                 | Good; one number for "on the shelf" and "set aside"                        |
| When data on screen is old | each page                                                     | 88 hand-written subscriptions                                              |

### The decisions that shaped it

| Decision                                                                  | What it gave                                                                     | What it costs now                                                                                                       |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| One object with one database for all tenants (`docs/plans/cloudflare.md`) | Speed, simple live updates                                                       | Tenancy by convention; one thread for everyone                                                                          |
| The log is the hub                                                        | History, feeds, bells and versions from one call                                 | The log is bent to serve each: deleting an order logs a made-up engineer change for the bell (`order-changes.ts:42-51`) |
| Core never imports a module                                               | New modules land without touching core (quotations and purchasing: 0 core files) | Dependencies that point backwards; core and modules are two parallel structures                                         |
| A convention is guarded by reading the source                             | Conventions hold                                                                 | 56 files, 7,318 lines, and several guards that another spelling passes                                                  |
| Two database engines                                                      | Fast local tests                                                                 | Two migration streams, two drivers, two meanings of a read inside a transaction                                         |

### What a change costs

Measured over the 328 commits since 1 December: of 127,263 added lines, **51% is the feature, 21% tests,
27% bookkeeping in parallel places** (docs, messages, importer, wiki, seeds, migrations). Each schema change
adds about 33,000 lines of generated snapshot on top. Since 1 November, 71% of the commits that touch a module
also touch core, and 45% touch a second module (review fixes that sweep several modules inflate this).

---

## C. Inventory of repeated solutions

Ordered by how much they shape the system. Each slice has the full table with references; this one keeps the
families that cross slices, and the strongest of the others. "Known when" says how to express what varies.

| Underlying problem                                  | Existing implementations                                                                                                                                                           | Shared structure                               | Must stay different, and known when                                                  | Share what, owned by whom                   | What goes away                                     | Risk                        |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------- | -------------------------------------------------- | --------------------------- |
| **Keep a statement in the tenant**                  | `inTenant`, `idInTenant`, `idsInTenant`, `tenantJoin`, `sameTenant`: about 1,240 calls in 259 files; about 109 inserts                                                             | one equality                                   | a dozen deliberate cross-tenant reads (at design time: a separate `platform` handle) | the `db` handle (D1)                        | the calls, two guards, three workarounds in SQL    | the handle is security code |
| **What did this change touch?**                     | `before`/`after` at about 80 log calls; child rows copied by hand in six saves (`purchases.ts:245`, `contracts/server/saving.ts:87`, …); `OrderDecision`; `captureRows()`          | rows before and after                          | the verb and the note (at the call)                                                  | the transaction (D2)                        | three representations of one fact                  | writes wrong data if wrong  |
| **Is what I show old?**                             | 58 `refreshOnActivity`, 30 `refreshOnRecordChange`, 10 `refreshOnChange`, about 45 `types` lists, `follows`, `watches`, `liveTypes`, 120 server `.refresh()`                       | "when X changes, ask again"                    | a page that must hold still; readings that come too often                            | what the query read, derived (D3)           | most of the lists, and their drift                 | too many refreshes          |
| **What is a contract (or any record)?**             | noun, icon, page; access rule; search source; number; look-up and 404; removal; log subject; link; bulk label: about 11 mechanisms; order facts in 241 files, contract facts in 22 | name, table, key, page                         | the rule; what blocks a deletion (functions)                                         | one definition per record (D6)              | registries that can be forgotten; 600–900 lines    | a god object                |
| **A small record with a dialog**                    | `equipment/server/categories.ts` and `automations/server/statuses.ts` are the same 130 lines; about ten more                                                                       | find, unique name, position, save, log, remove | blockers, a check                                                                    | `serveRecord().add/change/move/remove` (D6) | 500–700 lines, about 25 `subject()` helpers        | too many options            |
| **Engineer X is at order Y on day D**               | `order.engineerId` + `scheduledFor/Until`, `order_colleague`, `order_worker_days`, `schedule_stop`, `trip_stop` × `trip_offer`, `order_time`, "departed" log entries read as state | engineer × order × day                         | planned or done                                                                      | a `visit` (D4)                              | three tables, about 900 lines out, 400 in          | a summary on the order      |
| **Is X free? How full is X?**                       | `availability.ts`, three orders a day on the board (`board.ts:34`), workforce minutes, transport's own check, the assistant page's two-hour gap                                    | intervals per person                           | why someone is away (hidden)                                                         | one calendar per engineer (D4)              | four capacity rules, two collectors                | policy per tenant           |
| **It was completed**                                | reporter mail in TypeScript, six rules in SQL ("keep the two in step"), checklists, automations                                                                                    | from → to                                      | who listens                                                                          | the event's name, stored by the writer (D4) | three of four definitions, bug H1                  | past entries                |
| **What was this order worth?**                      | 11 calls of `priceOrders()` in 10 files, each gathering the same six facts; drafts reconcile copies (`changedOrders`, `keptTotal`, …)                                              | hours, costs, adjustments                      | an estimate or a fact (at completion)                                                | posted price lines (D5)                     | about 270 lines and most of a 355-line spec        | backdated contracts         |
| **Is there already an order for this?**             | five rules in checklists, condition, maintenance, energy, docks; none in two follow-ups; twelve places make orders                                                                 | one open order per reason                      | condition accepts anyone's order (a hook)                                            | an origin with a key, core orders (D4)      | five rules, `dock_escalation`, stuck alerts        | migration                   |
| **Ask X, if the tenant has it**                     | 17 of 39 hooks ask one known module one question                                                                                                                                   | an optional call                               | may it fail? (at the call)                                                           | `optional(api)` (D7)                        | 17 hooks, `enhances`, duplicate types              | provider named by consumer  |
| **Core's half and the modules' half of a registry** | access, notifications, search, timeline, site figures, daily jobs, imports, subjects, verbs, nav, labels, tables, messages, seeds: 14                                              | one list                                       | the switch                                                                           | one registration (D7)                       | 14 merges                                          | a wide change               |
| **An order changed**                                | `orders.created`, `saving`, `units`, `hoursChanged`, `committed`                                                                                                                   | one change                                     | cause and event (at the writer)                                                      | one `orders.changing` (D7)                  | four points, 18 calls with one listener            | the units' inner moment     |
| **The record as I opened it**                       | `RecordForm.filled`, `ShownRecord`, `EditedRecord`, hand-made state, `HeldDraft`                                                                                                   | record, version, key                           | a page or a dialog                                                                   | `Draft` (D8)                                | five concepts, 15 kit rules                        | central piece               |
| **Move a document from one state to the next**      | order table, invoice `nextStatuses`, quotation `if`s, purchase argument, shop `steps`                                                                                              | find, may it, as shown, write, log             | the effect (a function)                                                              | the order's table form for all              | five small machines, the missing check on invoices | an engine with callbacks    |
| **Send something and know it went**                 | invoices (send, then record), quotations and purchases (record, then send), signed work orders, reporter, automations (a durable queue)                                            | recipient, content, outcome                    | may it be retried? (per kind)                                                        | a table of effects that are due             | four meanings of "sent"                            | at-most-once per kind       |
| **A part on an order**                              | `order_line` (a list replaced on every save) and `loose_part` (a record)                                                                                                           | name, quantity, price                          | stock or not (a column)                                                              | one record per part                         | about 215 lines that guess which line was which    | installed apps              |
| **A card that may be empty and stays live**         | core `OptionalCard`; modules: six pairs of components in two slots; 9 of 20 contributed cards don't follow their record                                                            | load, empty, add, follow                       | the body                                                                             | one card contract                           | ten slots, `AddFirst`, six files                   | Svelte's async quirks       |
| **Whose clock?**                                    | browser cookie, server's zone (UTC), hard-coded Amsterdam, `energy_site.time_zone`                                                                                                 | the working day                                | a site of its own                                                                    | a time zone on the tenant                   | bugs H3 and H4                                     | a setting                   |
| **Migrate the schema**                              | `drizzle/` and `cloudflare/migrations/`: 58 of 66 shared migrations are byte-identical                                                                                             | all                                            | nothing any more                                                                     | one stream, the newest snapshot             | 1.5 million tracked lines                          | an old local database       |
| **Refuse a form by reading source**                 | 47 of 56 guard files walk the tree themselves, 10 comment strippers, 7 import parsers                                                                                              | walk, match, list                              | the pattern and exceptions (data)                                                    | one rule engine on the AST                  | walkers, 58 tests of regexes                       | low                         |
| **South can't touch North's X**                     | about 105 test titles, 10 access specs, 15 e2e files                                                                                                                               | another actor, same call, a 404                | portal rules                                                                         | the handle (D1), plus a replay              | about 1,500 of 2,614 lines                         | proves only what tests run  |

**Alike, but better apart.** Two ingest formats; the wallet and the stock ledger; the five texts on an order
(five audiences); the nine rule engines (a gate, a bell, a once-only mail and a daily run need different
guarantees); per-shell twins of a thin query (the gate is the point).

---

## D. Major opportunities

Four of these reinforce each other so strongly that they are one idea with four deliveries: D1, D2 and D3
are the database handle, and D6 gives it the names of what it sees.

### D1. The database handle is the tenant

**1. Observation.** 881 chains read or write a tenant table, and each depends on someone writing the scope.
In about one in eight the scope arrives through a variable, so no text guard can judge it. Nothing refuses an
office query without a scope: `docs/agents/tenancy.md:75` says a bare one "then stands out in review". The
reviewer read about thirty of those hidden ones and **found no leak**: the discipline holds, at the price of about
1,240 calls and some contorted SQL (`engineer.ts:87-93` writes the tenant in as a literal to stay under 100 bound values).

**2. Root cause.** Tenancy is modelled as a property of each query. It is a property of the connection.

**3. Design.** Every statement already passes one place, `parameterCheck` in `src/lib/server/db/index.ts:17`. In
SQLite a CTE shadows a table of the same name, so that place can put the tenant's rows in front:

```sql
with "order" as not materialized (select * from main."order" where organization_id = 'org-north'),
     "customer" as not materialized (select * from main."customer" where organization_id = 'org-north')
select … from "order" inner join "customer" on …
```

Any tenant table named anywhere in the statement, raw SQL and subqueries included, _is_ the tenant's. Naming one
too many is harmless, so reads are safe by construction. Builders do what a CTE can't: they add the condition to an
`update` or `delete`, and the tenant to an `insert`.

**4. Implementation model.**

```ts
export const db = facade(() => handleOf(storage(), actor().tenant)); // resolved when a query starts
export const platform = facade(() => handleOf(storage(), null)); // every tenant's: about 12 files may import it
```

**5. Before and after: a card with a unit's open orders.**

```ts
// today
.from(order)
.innerJoin(...tenantJoin(customer, order.customerId))
.innerJoin(orderUnit, and(eq(orderUnit.orderId, order.id), sameTenant(orderUnit, order)))
.where(and(inTenant(order), eq(orderUnit.equipmentId, id)))
// after
.from(order)
.innerJoin(customer, eq(order.customerId, customer.id))
.innerJoin(orderUnit, eq(orderUnit.orderId, order.id))
.where(eq(orderUnit.equipmentId, id))
```

| Dimension                        | Today                                  | Proposed                                                          |
| -------------------------------- | -------------------------------------- | ----------------------------------------------------------------- |
| To remember per query            | scope, joins, subqueries, the insert   | nothing                                                           |
| A forgotten scope                | another tenant's data, found in review | impossible for reads; a throw where no tenant is known            |
| Isolation tests                  | about 105 titles, per section          | the handle's own spec, and portal rules                           |
| Borne by the handle's maintainer | –                                      | about 100 lines of security code with a spec of every query shape |

**Seam and test.** The seam is the handle, not a helper. Test: `db.select().from(order)` without a `where`, as
South, answers South's 320 of 3,843 orders. That test survives any rewrite of the inside.

**6. What disappears.** The five helpers and their calls, two guards, the literal and `zoneTable` workarounds, and
the first rule of `CLAUDE.md`. The composite foreign keys stay as the second line for writes.

**7. Broader impact.** "One database or many?" becomes a deployment question that feature code never sees.

**8. Trade-offs.** Longer SQL in the logs. About 10–20 µs more per statement (measured). A small critical piece.

**9. Alternatives.** _A database per tenant_: right later, for operations (restore, export or erase one tenant,
isolation), not for simplicity; it needs a directory, outboxes and an answer for partners, who write two tenants in
one transaction. _Refuse unscoped SQL without adding the scope_: a good first day, but keeps every call. _Row-level
security for audiences too_: no, the portals legitimately read across it. The engineering slice rejected a
tenant-bound handle because it "must rewrite joins, subqueries and raw `sql`"; shadowing the tables is what makes that
rewriting unnecessary. Its other objection, that the scope is hidden from who reads the query, is real: the answer is
the import's name, `db` for the tenant's and `platform` for everyone's.

**10. Confidence: high.** Prototyped with the app's schema and drizzle on a copy of the demo data: twelve query
shapes, energy and condition status included, gave the same rows for four tenants on the same indexes. The
coordinator ran the mechanism on `workerd`: shadowing, joins, a query's own CTE and an update through a scoped
subquery all behave, and the index is used. **How to land it:** switch it on with every `inTenant()`
still there, then remove the calls section by section. _Corrected:_ a green suite with the calls still there proves only that
nothing broke. What counts is the suite with the calls silent, which [the experiment](slices/tenant-handle-experiment.md) ran on both adapters: every failure is explained, and the login library's tables still need their own checks. The prototype in `data-tenancy.md` had holes that Astra found (another spelling, `main.`, a conflict on a key
that all tenants share, `rowid`); the experiment's handle closes the first three; Undo's recorder must use primary keys instead of `rowid`. Representative isolation tests stay for every section.

### D2. The transaction remembers what it changed

**1. Observation.** There are thirteen protocols for changing a record (matrix in
[slices/write-path.md](slices/write-path.md)). Undo reaches 22 of the 203 office entry points that write, because each
needs a hand-made state, an inverse and a registration in core. Deletes went the other way: they copy rows from the
schema, and every `defineRemoval()` got Undo for free. Whether a change can be undone is read from the log: a second
entry makes it final (`undo/run.ts:127-132`), so logging more thoroughly costs Undo.

**2. Root cause.** The transaction is the only place that sees every write, and the one place that records nothing.
So the log, Undo, versions and announcements each rebuild "what changed" from what the author chose to say.

**3. Design.** One `change()` opens every writing transaction. It wraps drizzle's `tx`, so it knows each touched row;
when Undo is offered it keeps the first and last image of each.

**4. Implementation model.**

```ts
change(work, { undo?: "offer" | "required", batch? }): Promise<T & { undo?: UndoOffer }>
final(tx, "customer_told");                     // where the effect is, by core or a module
tenantTable("stock_movement", …, { takenBack: "counter-entry" }); // a ledger isn't put back but answered
```

At commit the touched tables become records (through D6), and from those follow the announcement, the version and
the check that something was logged. `recordActivity()` keeps the story: the verb, the note.

**5. Before and after: Undo on editing a contract.** Today a module can't: a state type, an inverse that rewrites the
coverage, a name, and a line in core that imports the module. After: `db.transaction(` becomes
`change(…, { undo: "offer" })`, and the page passes the offer to its toast.

| Dimension                | Today                                               | Proposed                                           |
| ------------------------ | --------------------------------------------------- | -------------------------------------------------- |
| Per undoable change      | state, inverse, name, registration, round-trip spec | one option, and `final()` where something went out |
| Child rows               | copied by hand, or the entry and version are lost   | seen                                               |
| Undo with a second entry | refused                                             | works                                              |
| Maintainer               | six operations                                      | one mechanism whose mistakes write wrong data      |

**Seam and test.** `tenantDump()` before the change equals the one after Undo, for every change that offers it. That
harness exists.

**6. What disappears.** `OrderDecision` and its three inverses, the operations registry, "exactly one entry", "modules
can't register". About 250 lines. **The gain is reach, not size.**

**7. Broader impact.** The four jobs of the log separate: facts from rows, the story from people.

**8. Trade-offs.** 2.6 times the statements when Undo is offered (15 became 39 for an order form). Where Undo is
offered stays the owner's choice (`docs/plans/undo.md`, Q8).

**9. Alternatives, and an earlier "no".** The undo review rejected a row journal: "it puts rows back without the
domain's rules, refuses whenever a busy row (a material's stock) moved, and adds generated triggers on 75 tables to two
runtimes" (`docs/reviews/undo/fable.md`). Each has an answer now: `undo.restoring` lets a domain refuse what came back,
a table policy answers busy rows, and wrapping `tx` needs no trigger. _Event sourcing_ stays rejected: lists, importer
and seeds all work on rows. _A command object per change_ stays rejected: 78 of about 200 log calls say something only
the domain knows, and the large services call each other inside one transaction.

_Corrected:_ Astra broke the prototype three ways: undoing a new record also deleted a child added later, swapped positions
couldn't be put back, and a statement run with `.run()` wasn't seen. As the default way back, it's dropped.

**10. Confidence: high that it works, medium on cost** (before the correction above). The prototype replays an order form's statements on the real
schema (a unit removed with its checklist, lines replaced, stock moved), lets another order take stock, and undoes it:
every table is equal except stock and its ledger, as intended. The coordinator re-ran it, and checked `rowid` in
`returning` and deferred foreign keys on `workerd`. The worst case is a partner's order, which writes in another tenant:
those keep an `undo` of their own.

### D3. A query's reads are known, so nobody declares freshness

**1. Observation.** Three reviewers arrived here separately. About 45 lists name by hand what makes a page old, and
they have drifted: by static reading, 33 leave out a type their query reads (some are covered by a parent, some may be
on purpose). Visible today: the customers' and engineers' lists count open orders but follow only `customer` and
`engineer` (`src/routes/(app)/customers/+page.svelte:10`); six lists follow nothing; nine contributed cards don't
follow their record.

**2. Root cause.** The dependency is known exactly in the SQL, and written down in the page.

**3–4. Design.** The same handle notes the tables each query reads, per remote function, and those a change wrote. The
feed that every tab already has then names the queries that are outdated, after the access check as now. A page that
must hold still says so (`hold`): the office's record page keeps its "changed elsewhere" notice, the board doesn't
move under a drag. Record pages keep following their one record; it is lists and cards that derive.

**5. Before and after: show a unit's open orders in the customers' list.** Today: change the query, know that the
page's `types` must grow, know that the planner has a second page with the same list. After: change the query.

**6. What disappears.** Most of 88 subscriptions, `follows`, `watches`, `liveTypes`, and the reason for many of the 120
server refreshes.

**7. Broader impact.** A module's card is live without its author knowing how, and the same record of reads feeds the test
guard below.

**8. Trade-offs.** Precision is per function, not per record: every open order list refreshes on any order. It leans on
SvelteKit's query cache, as the service worker already does. Sensor feeds keep their own live queries.

**9. Alternatives.** _A `reads: […]` list on each query_ moves the list and keeps the drift. _A response header with
types and records_ is more precise and more machinery; it is the next step if per-function proves too coarse.

**10. Confidence: high on the problem, medium on the runtime.** **Do the guard first, whatever happens:** let the
server test harness record what a query read and fail when a page's `types` miss it. It finds the drift now and costs
nothing at run time.

### D4. The order gets visits, events and a reason

**1. Observation.** The row says "one engineer, once" (`src/lib/server/db/schema/orders.ts:26-72`). Around it grew
colleagues, days per colleague (one range each, so "Monday and Wednesday" can't be stored), stops per day, offers for
trips, registered time, and "departed" read back from the activity log. A crew shares one status: when Anna starts on
Monday, Bob has no "On my way" on Tuesday. `invoiced` is stored both as a status and as "on an invoice", so "done" is a
set of two in 35 files, and everyone who waits for "completed" must remember that voiding an invoice also leads there.
Automations forgot (bug H1). And twelve places make orders, each keeping the reason its own way or not at all, five with
their own idea of "is there one already?".

**2. Root cause.** Three nouns are missing. The **visit** (someone's time), the **event** (what happened, by name) and the
**reason** (what called for the work).

**3–4. Design.**

```ts
visit: { id, orderId, engineerId | null, startsAt, endsAt, position, departedAt, startedAt, finishedAt }
putVisits(tx, orderId, { add?, move?, remove? }, { clash: "refuse" | Acknowledged[] })  // the only writer
visitsOn({ from, until }, scope)                                                        // the only reader
settle(tx, orderId)      // status, engineerId, scheduledFor/Until, laborHours: a summary, from facts
order.billedAt           // instead of the status `invoiced`
activity.event           // "planned" | "completed" | "billed" | "unbilled" | …: one word, for bell, mail, hooks
requestWork(tx, { origin: { type, id, key }, once: "open" | "ever", draft })            // the only way from a reason
```

The summary keeps the 54 files that read `order.scheduledFor` working, and installed apps too; `laborHours` already
works this way. An `origin` with a key per occurrence is what energy's alerts have today, and energy is the module whose
alerts can't be raised twice. If the origins prove themselves they can grow into **findings** with a life of their own
(open, ordered, settled, dismissed): one "needs attention" list for five modules ([slices/assets.md](slices/assets.md)).

**5. Before and after: "On Tuesday Jan goes instead of Erik", on a job from Monday to Wednesday.**

| Dimension                 | Today                                                                                            | Proposed                          |
| ------------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------- |
| Can it be stored?         | No: Erik would need two ranges                                                                   | Tuesday's visit gets Jan          |
| The planner               | two dialogs, and the nearest fit is wrong                                                        | drags Tuesday's card              |
| The developer must know   | lead or colleague, offsets from day one, "no row means every day", stops, `movedWindow`, `ledBy` | a visit                           |
| Each engineer's own state | one status for all                                                                               | each departs, starts and finishes |
| Undo                      | five columns of the order, not the crew                                                          | the visit rows (D2)               |

**6. What disappears.** Three tables, about 900 lines for 400 back; one status, two verbs, `moveInvoiced()`; five "already?"
rules; an `order_request` that is written only to ring a bell (`follow-up.ts:75-87`).

**7. Broader impact.** The board, the planner's day, the map, "My work" and the customer's calendar become five layouts of
one query. One calendar per engineer can say who is busy, asked by the writer: of twelve ways to give someone work, only
two check for a clash today.

**8. Trade-offs.** The summary is a second copy, with one writer and a spec that recomputes it. Extending a job is rows,
not a column. Setting "Scheduled" by hand without a day disappears: **a product decision**.

**9. Alternatives.** _Job and visit without the order_: number, units, price and the customer's view all belong to the
order. _A request table before it_: number, photos, units and chat would have to move on acceptance. _One rule engine for
the nine_: they need different guarantees; they should share the event's name and the door for work.

**10. Confidence: high on the visit and the event as concepts, medium on the exact schema.** `docs/plans/my24service/schema-map.md`
already recommended `order_assignment`. **The moment matters:** the colleague and day tables are two days old, and as far
as the repository shows no tenant has moved yet.

### D5. An amount gets a moment

**1. Observation.** `priceOrders()` (`src/lib/orders/server/pricing.ts:59`) is the one place that prices, which is a real
strength, and it takes no notice of status. A higher rate, a deleted contract (`removeContract`: "Nothing refers to a
contract") or a module switched off changes what an invoiced order shows and what last year earned. Finished work that isn't
on a draft yet is billed at the new rate without a word. Once it is on a draft, about 270 lines reconcile the copy with the
live price and ask the user which one they meant.

**2. Root cause.** A price is a function of settings, with no moment at which it becomes a fact.

**3–4. Design.** Open work is an estimate, as now. When the work is done, its price is posted as lines that say what they
are (`labour`, `material`, `travel`, `included`, `agreed`), and only a change to the order's own facts posts it again.

```ts
pricesOf(ids); // done: the rows; open: priceOrders(), as now
settlePrice(tx, orderId); // called by the five writers of an order's own facts, never by a setting
```

The same idea, one size smaller, for documents: the invoice keeps the names and letterhead it was issued with, and issuing
one posts the version that was shown, as quotations and purchases already do.

**5. Before and after: rates go up on 1 January.**

|                                   | Today                                                | Proposed         |
| --------------------------------- | ---------------------------------------------------- | ---------------- |
| December's work, on a draft       | a notice per order, and the office chooses per draft | December's price |
| December's work, not on a draft   | January's price, silently                            | December's price |
| Last year's revenue, budgets      | rise                                                 | unchanged        |
| Sorting or filtering on the total | up to 10,000 orders priced in memory                 | a SQL column     |

**6. What disappears.** `changedOrders`, `importedLines`, `keepAmounts`, `updateAmounts`, `keptTotal`, the callout, most of a
355-line spec.

**7. Broader impact.** Statistics, budgets, lists and exports read the same column as the invoice, so they can't disagree
with it.

**8. Trade-offs.** A contract entered late no longer takes effect by itself; it needs "Price again". **A product decision:**
the wiki now promises "The current rates apply whenever the office prices an order".

**9. Alternatives.** _Dated rates_ need dates on engineers, charges, contracts and modules, and still recompute. _Freeze only
when invoiced_: smaller, but leaves finished work billed at a later rate.

**10. Confidence: high on the problem, medium-high on the design.** A first step without any decision: `pricesOf(ids)`, so
ten files stop gathering the same facts.

### D6. A record type has one definition

**1. Observation.** Five commits that each added one or two record types touched 42 to 60 files. Not because of the
feature alone: about eleven mechanisms (log, access, search, undo, versions, numbering, links, look-ups, removal, lists,
export) each have a registry keyed by the same string. This is the open item of October's finding 7, and four reviewers met
it from different sides.

**2. Root cause.** Each mechanism was built well and separately. The record itself has no home.

**3–4. Design.** Two halves, because the browser may not see tables.

```ts
// a leaf that imports types only
export const contractRecord = defineRecord("contract", {
	noun: m.contracts_activity_subject,
	icon: FileCheckIcon,
	label: "number",
	page: { route: "/(app)/(modules)/contracts/[number]", by: "label" },
	notFound: (number) => m.contracts_not_found_number({ number }),
	fields: {},
});
// server
export const contracts = serveRecord(contractRecord, {
	table: contract,
	read: { office: true },
	numbers: contractNumberFormat,
});
contracts.byKey(number); // look-up and 404
contracts.batch(numbers, load); // ids, versions, rows: in the order that matters
contracts.save(tx, { before, values, version });
contracts.remove({ blockers });
contracts.add(input); // and change, move: for a small record that needs no more
```

Three kinds mirror what the access registry has: a record, a part, a setting. **Admission rule:** a fact belongs here only
if two generic mechanisms need it. Forms, columns and pages never do. If a small record needs a sixth option, it calls
`save()` inside a service of its own.

**5. Before and after: contracts get a hover card.** Today: a preview, a rewritten link, a batch query copied from another
domain with an order-sensitive recipe, a branch in the log's sentence, a column. After: one `preview` line and
`contracts.batch()`.

| Dimension                            | Today                   | Proposed                         |
| ------------------------------------ | ----------------------- | -------------------------------- |
| Mechanisms that can be forgotten     | about eleven            | none, or a type error            |
| Two near-identical 130-line services | yes, and about ten more | a definition each                |
| Files for a new type                 | 42–60, feature included | about 5–7 fewer: say so honestly |

**6. What disappears.** Seven name look-ups, nine search sources' bodies, seven link components, five hand-kept type lists,
about 25 `subject()` helpers: 1,100–1,600 lines over both halves.

**7. Broader impact.** D2 and D3 need the map from table to record; this is where it lives. The wiki's index and the
mobile file list can read it.

**8–9. Trade-offs and alternatives.** Generic types over drizzle tables can be slow: keep them generic in the table only.
Generating it from the table fails: noun, rule and page aren't in it.

**10. Confidence: high** for the browser half, medium-high for the server half. Tried on the awkward types: `order_type` and
`company` fit as settings and absorb two special cases in `version.ts`; `saved_view` gains little.

### D7. Domains, some with a switch

**1. Observation.** Of 39 server hooks, 17 ask one known module one question, and the comments say so: "The checklists module
answers; without it, there are none" (`src/modules/condition/api/extensions.ts:147`). Because a module that only `enhances`
another may not call it, the owner of the data must depend on each of its readers. At a `skip` point, _off_, _empty_ and
_failed_ all become `[]`. Fourteen registries have a hand-written core half and a contributed half. The order in which
modules act on an order's completion is the alphabet, and one correct result depends on "materials" sorting before
"partners". No module was ever removed in 1,756 commits.

**2. Root cause.** "Works without" was enforced as "may not know".

**3–4. Design.** Let anything name anything, and let nothing use an optional thing without handling its absence:

```ts
export default defineApi("checklists", () => ({ pointsForUnit, inspectionSql, findingsOf })); // api/server.ts
const points = await optional(checklists)?.pointsForUnit(unitId, kept); // undefined while it's off
```

_Invert only when the owner treats every answer alike_ (adds, lists, lets anyone refuse). _If you want one fact, call who has
it._ The gate still refuses outsiders, and `module-gate.spec.ts` proves it, which is why this can be relaxed safely. Then
let core domains register the way modules do, with the switch as a property.

**5. Before and after: a component is checked by its unit's template points.** Today: a type and a collector in condition,
an answer in checklists that imports condition's type, a `contribute()`, an `enhances`, and `collect(…).flat()` beside a
`modules.includes("checklists")`. After: a function in checklists and one call.

| Dimension                                     | Today                    | Proposed                                        |
| --------------------------------------------- | ------------------------ | ----------------------------------------------- |
| Edits to the data's owner for the next reader | 3                        | 0                                               |
| Off, empty, failed                            | all `[]`                 | `undefined`, `[]`, throws                       |
| Finding who answers                           | search for contributors  | go to definition                                |
| Ways to contribute                            | 8 kinds, 11 with options | 4: declare, contribute, take part, `optional()` |

**6. What disappears.** Up to 17 hooks, seven slots, `enhances`; `orders.committed` with 18 calls for one listener whose card
already follows the feed (three reviewers: delete it now); one of two boundary specs. After all of it, 75 points become about 30.

**7. Broader impact.** Who depends on whom becomes readable from the imports, and the order in which modules act follows from
who calls whom instead of from the alphabet.

**8. Trade-offs.** Consumers name their providers. They already do, in comments.

**9. Alternatives.** _Feature folders with flags_: simplest to read, but a forgotten check is silent, with 20 modules times four
audiences. _Moving every folder_: remote functions are identified by their file, so installed apps break. Unify the
registration first; move files last or never.

**10. Confidence: high** on `optional()`, which can go pair by pair, starting with condition, checklists and parts-shop (ten
points). Medium on the rest.

### D8. An edit is a draft with an identity

**1. Observation.** A form that behaves takes about 18 ideas: `RecordForm`, `EditedRecord`, `ShownRecord`, `HeldDraft`,
`lineItems`, `withoutValue`, `partSnapshot`, versions, keys and more. They leak: the edit pages of contracts and materials
post a version but lack `EditedRecord`, so a refusal says "load the latest version" and offers no way to (bug H8). A lost
answer lets a create happen twice.

**2. Root cause.** SvelteKit's `form()` keeps input per function, knows only touched fields, and has no notion of the record,
its version or its rows. Each is added beside it.

**3–4. Design.** The edit is an object; `form()` is its transport.

```ts
const draft = openDraft({
	form: (plan) => (plan ? updatePlan : createPlan),
	record: () => plan, // live; frozen with its version while open
	open: () => open, // a dialog; left out: as long as the page
	keep: "plan", // kept with the history entry
	values: (plan) => ({ intervalMonths: plan?.intervalMonths ?? 12 }), // the one mapping
});
```

`<FormDialog {draft}>` and `<RecordForm {draft}>` post id, version and key. The key goes to the server, which answers the
same key with the record it already made. That is also exactly what the offline outbox for notes does by hand.

**5–6.** The small plan dialog goes from about 85 lines to 50. `ShownRecord`, `lineItems`, `withoutValue`, `partSnapshot`,
`HeldDraft`, `EditedRecord`, a list of 36 dialogs in a spec and 15 rules of `kit.md` merge into one thing to learn.

**7.** Every create becomes safe to repeat, online too, not only what goes through the outbox.

**8–9.** A central piece every form depends on; signatures and uploads need the raw form. _Leaving `form()` for `command()`_
is simpler but needs JavaScript, which the app avoids.

**10. Confidence: high** that the concepts merge, medium on size. Build it for one dialog, then the order form.

### Smaller, and worth doing

| What                                                                               | Why                                                                                                                             | Slice                     | Confidence    |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | ------------- |
| **One migration stream, only the newest snapshot**                                 | 79% of all tracked lines are old snapshots (counted: 1.53 of 1.94 million), and tests run migrations that production never runs | engineering, data-tenancy | high          |
| **`db` inside a transaction is that transaction**, as in production                | on libsql it is another connection that sees the state before; 99 transactions can reach such a read                            | write-path                | high          |
| **One runtime**: the Durable Object's storage contract on `node:sqlite`            | two drivers and two meanings of a transaction; prototyped in about 40 lines                                                     | data-tenancy              | high          |
| **A time zone and language on the tenant**, one `Actor` for "who is this work for" | bugs H3 and H4; five stores                                                                                                     | data-tenancy              | medium-high   |
| **A `person` table per tenant**; better-auth keeps users and sessions              | inviting, accepting and leaving in one transaction; three ways of leaving today                                                 | data-tenancy              | medium-high   |
| **A table of effects that are due**                                                | a crash between commit and mail loses the mail; automations already built the durable version                                   | write-path                | medium        |
| **The order's table form for every document's states**, with "as shown" required   | five small machines, one missing check                                                                                          | commerce                  | medium-high   |
| **One record per part on an order**                                                | about 215 lines guess which line was which                                                                                      | commerce                  | medium-high   |
| **Stock that says what is set aside**; a wallet entry that names its credit        | bug H6; `replayWallet()` on every page                                                                                          | commerce                  | high          |
| **Checklists and condition become one module** with a _part kind_ per category     | 11 points between them, defects stored twice                                                                                    | assets                    | medium-high   |
| **One card contract for record pages**                                             | six pairs of components, alphabetical order, nine cards that go stale                                                           | module-system, ui-client  | medium-high   |
| **`readOrders(scope, …)`**, the sibling of `readUnits`                             | short order rows selected by hand 18 times                                                                                      | read-path                 | high          |
| **An alias map for moved remote functions** in `cloudflare/entry.ts`               | 533 of about 542 functions are frozen by file path for installed apps; it blocks every rename                                   | ui-client                 | high          |
| **One rule engine on the AST; the kit as the only thing in scope**                 | 26 of 56 guard files can go, 24 become declarations                                                                             | engineering               | high / medium |
| **`<SourceLink symbol>`** in the wiki                                              | 44% of wiki page changes since 1 December only corrected line numbers                                                           | engineering               | high          |

---

## E. The ideal architecture

### Principles

1. **Say it once, at the edge.** Who, where and as what is an actor. Nothing below asks again.
2. **The database handle owns what it knows**: the tenant, what was read, what was changed.
3. **Facts have a moment.** Before it an estimate; at it, posted; after it, only another posting.
4. **People say what happened; status is derived.**
5. **A record knows itself. A domain owns its records.**
6. **Anything may be named. Nothing optional can be used without its absence being handled.**
7. **A rule is a property of the program before it is a text about it.**

### Shape

```mermaid
flowchart TB
  E["Edge: gate, cron, token, push, partner"] -->|"runAs(actor)"| D
  subgraph D["Domains: orders, customers, equipment, engineers, billing, stock, checklists …"]
    R["records: defineRecord + serveRecord"]
    SV["services: what only this domain knows"]
    API["api: called directly, or through optional()"]
  end
  D --> C["change(work)"]
  D --> Q["db: queries"]
  subgraph H["The database handle"]
    SC["scope to the actor's tenant"]
    RD["note what a query read"]
    WR["remember what a change wrote"]
  end
  Q --> H
  C --> H
  H --> DB[("SQLite: one, or one per tenant")]
  WR -->|at commit, via records| O["announcement · edit version · undo · recently deleted · 'was it logged?'"]
  C -->|"due(tx, effect)"| X["effects: mail, push, partner messages"]
  O --> FE["one feed per tab"]
  RD --> FE
  FE -->|names outdated queries| UI["answers and drafts in the shells"]
```

### Domain model

- **Order**: what was asked, for whom, about which units, for which reason. Number, type, priority, origin. A summary of
  its visits, written by one function.
- **Visit**: one person (or nobody yet), one day, one order. Planned times, then what happened. Hours belong to it.
- **Price line**: what done work is worth, by kind. An estimate has none.
- **Document**: an envelope around lines with two parties as they were, a table of moves and a list of what was sent.
- **Ledger entry**: stock and credit; each names the claim it settles.
- **Observation and finding**: a checklist, a meter, a dock and a date observe differently and are identical after that:
  something is found, against a norm, that may call for work. An order's origin is a finding.
- **Person**: someone in this company, invited, here or gone, with roles and at most one login.

### Foundational primitives

The whole set a feature author needs:

| Primitive                                    | Replaces                                                           |
| -------------------------------------------- | ------------------------------------------------------------------ |
| `runAs(actor, work)`                         | locals, runs, admitted, zone, `asSystem` by hand in seven places   |
| `db`, `platform`                             | five tenancy helpers                                               |
| `change(work, { undo })`, `final()`, `due()` | thirteen protocols' shared obligations                             |
| `defineRecord`, `serveRecord`                | subjects, look-ups, rules' tables, removals, search sources, links |
| `optional(api)`, `contribute()`              | eight kinds of extension point                                     |
| `defineList` (as it is), `defineMoves`       | lists; five state machines                                         |
| `openDraft`, `recordCard`                    | the form kit's seven parts; cards in two slots                     |

### State, execution and recovery

- **Ownership.** Rows are the truth. A summary (an order's status, stock) has one writer and a spec that recomputes it.
- **Execution.** A gate or a cron opens an actor. A change runs in turn, next to its database. Effects outside wait in a
  table and start after the commit; each kind says whether it may be tried again.
- **Recovery.** Interrupted before the commit: nothing happened. After it, before an effect: the row is there and the next
  run picks it up. The same attempt twice: its key answers with what was made. An occurrence twice: its origin's key.

### How a developer adds a feature: "vehicles, with a yearly test"

1. A domain folder with a `switch`. A table through `tenantTable()`. `defineRecord` and `serveRecord`.
2. A list with `defineList`, a form with `openDraft`. Undo, history, live updates, search, links, export and recently
   deleted are there.
3. A norm ("the test expires on …") that reports a finding. The order, "only once" and the way back when it's done or
   cancelled are core's.
4. A card on the engineer's page with `recordCard`.

What the author writes is what is special about vehicles.

### Three existing features, walked through

**A three-day job, two engineers, and the mail fails.** Planning writes visits; the calendar is asked inside the
transaction and a clash is shown, not hidden. Anna departs on Monday: her visit says so, the customer hears it. Bob departs
on Tuesday, with a button of his own. Finishing the last open visit asks for the signature. The change posts the price,
materials and checklists take part and may refuse, and the work order's mail is due. The object restarts before it is sent;
the next run sends it, and the order's page says when it went.

**An invoice is voided.** `setBilled(tx, orders, null)` stores the event `unbilled`. Nobody who waits for `completed` hears
it. The orders keep their posted price, so the next draft says the same amount, whatever the rates are now.

**The hardest: work sent to a partner company.** One transaction writes two tenants. The handle resolves the tenant when a
query starts, so inside `across(peer)` it is the peer's; this keeps working in one database. Undo of such a change stays
hand-made, because this tenant must not put back another's rows. Only if tenants ever get a database each does it need
messages and two new states, "sending" and "withdrawing". That is the honest price of that step, and a reason to take it last.

### How they reinforce each other

The handle sees tables; records give them names; so a commit can announce, version and undo. Events and origins make the
story precise, so the log no longer has to carry facts. With freshness derived, a card is one declaration. With `optional()`,
the order in which modules act follows who calls whom. With one runtime, all of it is tested where it runs.

---

## F. Transformation roadmap

**One assumption decides the order: no customer works in Fieldworks yet.** The repository shows rehearsals and a staging
import, no cutover; if that is wrong, the domain steps need migrations of real history from the start. Changes to what is stored (visits, billing, posted prices,
origins, persons) are cheap now and need careful migrations of real history later. Changes to the platform (the handle,
records, `optional()`) cost the same at any time. So after the quick wins and the safety net, the domain goes first.

Size: S = one session, M = a few, L = a project with its own plan.

### 1. High impact, now

| Step                                                                                        | Size | Unlocks                           | Risk              |
| ------------------------------------------------------------------------------------------- | ---- | --------------------------------- | ----------------- |
| Fix the bugs of section H                                                                   | S–M  | trust in what follows             | low               |
| One migration stream, newest snapshot only                                                  | S    | tests run production's migrations | low               |
| `db` is the running transaction                                                             | S    | D2                                | low               |
| Delete `orders.committed`                                                                   | S    | D7                                | low               |
| Freshness guard in the test harness                                                         | S–M  | D3; finds today's drift           | none              |
| The alias map for moved remote functions                                                    | S    | every rename                      | low               |
| **D1, step 1:** the scoping handle on, all `inTenant()` still there, full suite and staging | M    | D1, step 2                        | low: scopes twice |

### 2. Foundational, by deliberate migration

| Step                                                                            | Size | Needs          | Decision by the owner                   |
| ------------------------------------------------------------------------------- | ---- | -------------- | --------------------------------------- |
| D4a. Named events and `billedAt`                                                | M    | –              | –                                       |
| D4b. **Visits**, with the order's summary, then one calendar                    | L    | D4a helps      | "Scheduled" without a day               |
| D5. `pricesOf()`, then posted prices                                            | M–L  | D4a            | does finished work follow a later rate? |
| D4c. Origins and `requestWork()`                                                | M    | –              | –                                       |
| D1, step 2: remove the calls by codemod, section by section                     | M    | D1, step 1     | –                                       |
| D6. Records: browser half, then server half type by type                        | L    | the alias map  | –                                       |
| D7. `optional()` for condition, checklists and parts-shop; then the other pairs | M    | –              | –                                       |
| D2. `change()`: `unitStatus` first, then contracts, then the order form         | L    | `db` is tx, D6 | where Undo is offered                   |

### 3. Ambitious, worth exploring

| Step                                                   | First experiment                                                                               |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| D3 at run time: the feed names outdated queries        | two days on `/engineers`, `/orders` and one record page, with `TIMING_LOGS`                    |
| D8. `openDraft`                                        | the maintenance plan dialog, then the order form                                               |
| Findings with a life of their own                      | docks and condition, after origins                                                             |
| Checklists and condition as one module with part kinds | the migration, on a copy of staging's data                                                     |
| Persons per tenant                                     | accepting an invitation in one transaction                                                     |
| One runtime on `node:sqlite`                           | keeping other requests out of an open transaction on Node                                      |
| A Durable Object per tenant                            | only when a tenant must be restored, exported or erased alone, or tenants slow each other down |
| The app takes its pages from its server                | the stores' rules on downloaded code first: a legal question                                   |

### 4. Attractive, and rejected

| Idea                                                        | Why not                                                                                                  |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Event sourcing                                              | lists, importer and seeds work on rows; all would need projections                                       |
| One `defineDocument` for invoices, purchases and quotations | an invoice moves other records, a purchase follows its lines; callbacks would hide the algorithm         |
| One generic asset tree                                      | serial number, model and dates would become optional, and most energy consumers are deliberately no unit |
| One rule engine                                             | a gate, a bell, a once-only mail and a daily run need different guarantees                               |
| One ledger framework                                        | two users of 30 lines each                                                                               |
| One remote function for all audiences                       | who is both a member and an engineer needs the engineer's view in that portal                            |
| Shells as a description                                     | a configuration language for five users; they differ in task                                             |
| Forcing `transport` onto orders                             | it is a second application for one haulier (`transport/server/intake.ts:23`): decide what it is instead  |
| A database per tenant _for simplicity_                      | D1 gives most of that without moving a byte                                                              |

### What the owner should decide

1. Does finished work keep the rates of the day it was done? (D5)
2. May "Scheduled" without a day disappear? (D4)
3. Is `transport` a demo or a product?
4. Is condition sold separately from checklists?
5. Should an issued invoice keep the names and address it was issued with? The wiki now says to keep the PDF; worth asking
   the accountant.
6. Where is Undo offered, once it can be everywhere? (D2)

---

## G. What should remain unchanged

| Decision                                                                    | Why it works, and what to preserve                                                                                    |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **Gated sets** (`remote-functions.ts`)                                      | The right guarantee at the right place. D1 is the same idea applied to the database                                   |
| **`Refused` and `gated()`**                                                 | One way to refuse, thrown, rolled back, on the right field, also from a module                                        |
| **The access registry**                                                     | A rule is SQL; deny by default; a part asks its parent. Tenancy leaves it, audiences stay                             |
| **Audience readers** (`readUnits`, `readWorkRecord`)                        | A property an audience may not see is absent from the type                                                            |
| **`orderTransitions`**                                                      | Buttons and server read one table. D4 adds rows and moves some to visits                                              |
| **`createOrders()`, `priceOrders()`, `moveOrderStock()`** as only doors     | They make D4 and D5 cheap. `moveOrderStock()` asks what an order should hold and moves the difference: copy that idea |
| **`captureRows()` and `tenantDump()`**                                      | Ask the schema. D2 is this applied to every write, and tested by it                                                   |
| **`defineList()`**                                                          | The best primitive of the client; the model for D6 and D8                                                             |
| **One feed per tab**, filtered by what the viewer may read                  | D3 builds on it                                                                                                       |
| **Composite foreign keys with the tenant**                                  | They refused a forged insert with everything else switched off                                                        |
| **Hooks in the owner's transaction; `afterCommit()` dropped on a rollback** | No partial state can be seen                                                                                          |
| **New modules landing without core edits**                                  | Keep `contribute()` for sets that are really open                                                                     |
| **The parameter limit checked in every environment**                        | The proof that a check at the handle works                                                                            |
| **The server harness, `module-gate.spec.ts`**                               | Real functions on real SQL; the model for derived tests                                                               |
| **"Code reckons, the model judges, a person decides"**                      | And the page works without an API key                                                                                 |
| **Comments that state reasons and measurements**                            | They are why this review could test the decisions instead of guessing at them                                         |

---

## H. Bugs met on the way

Found by reading; none reproduced in the running app. ✔ = the coordinator also followed the code.

| #   | Bug                                                                                                                                                                                                                                                                                        | Where                                                                            |     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- | --- |
| H1  | **Voiding a sent invoice sets off "Completed" automations again**, mail to the customer included                                                                                                                                                                                           | `orders/server/lifecycle.ts` `moveInvoiced()` → `automations/server/index.ts:37` | ✔   |
| H2  | **Automatic planning of critical units can make a new order every day**: an expired inspection leads to a _maintenance_ order, whose completion sets no validity. Only with automatic planning on (off by default)                                                                         | `condition/server/automatic.ts:138`, `checklists/server/field.ts:178`            | ✔   |
| H3  | **Automation mail tells times in UTC in production**: 09:00 reads 07:00 in summer. CI sets `TZ=Europe/Amsterdam` and no test looks at the time in the mail                                                                                                                                 | `automations/server/engine.ts:167`, `mail.ts:75`                                 | ✔   |
| H4  | A quotation closes at midnight UTC, one or two hours after the Dutch day it was valid until. _Corrected:_ too late only if the Dutch day was meant                                                                                                                                         | `quotations/server/offers.ts:37,47`                                              | ✔   |
| H5  | A quotation's discount doesn't reach the order's parts. _Corrected:_ a test expects the full price and the docs keep an offer and its bill apart, so it's a question for the owner, not a bug                                                                                              | `quotations/server/offers.ts:40,312`                                             | ✔   |
| H6  | A stock count books parts twice when parts for planned jobs still lie on the shelf and are counted along. _Corrected:_ it's right if they were set aside; nothing tells the counter which is meant                                                                                         | `materials/detail/stock.remote.ts:46`                                            | ✔   |
| H7  | **Undo of a status change is always refused when an automation answers it** with a status or an alert, though the toast offers it. One that only mails can be undone after the mail went out                                                                                               | `automations/server/progress.ts:67`, `activity.ts:43`                            | ✔   |
| H8  | A refused edit of a contract or material offers no button to load the latest version. _Corrected:_ opening the page again does it                                                                                                                                                          | their `edit/+page.svelte` lack `EditedRecord`                                    | ✔   |
| H9  | An invoice can be issued, or mailed, other than as shown                                                                                                                                                                                                                                   | `invoices/invoice-status.remote.ts:15`                                           | ✔   |
| H10 | A checklist completed by a colleague is recorded as the lead engineer's                                                                                                                                                                                                                    | `checklists/server/field.ts:170`                                                 | ✔   |
| H11 | Customers', engineers' and equipment lists don't notice orders changing. _Corrected:_ equipment was missing here                                                                                                                                                                           | their `+page.svelte:10`, `equipment-table.svelte:68`                             | ✔   |
| H12 | **An interrupted acceptance of an invitation can't be repaired from the app**                                                                                                                                                                                                              | `invite.remote.ts:86-95`                                                         | ✔   |
| H13 | Energy's asset register shows made-up power to tenants without a simulation (a chip says it's a demo)                                                                                                                                                                                      | `energy/routes/(app)/[site]/assets/+page.svelte:43`                              | ✔   |
| H14 | A failed read of checklists while a component's dialog loads can clear its points on save                                                                                                                                                                                                  | `condition/components.remote.ts:88`                                              | ✔   |
| H15 | An energy alert whose order was deleted can only be resolved, not ordered again; maintenance's site summary is off by a day; the parts shop offers stock that is in vans; engineers' open orders are counted differently on two pages; premium contracts also cover travel since `charges` | sections 7 and 9 of the assets, commerce and planning slices                     |     |
| H16 | No restore procedure in the repository: the README counts on 30-day recovery, but no code or document says how. _Corrected:_ that doesn't mean it's impossible                                                                                                                             | `cloudflare/`                                                                    |     |

_Corrected:_ this section said that no security hole was found. Astra saw one, and a test reproduced it: **a live stream that is
open keeps answering after its reader's membership is taken away**, with which records change, what was done, by whom, and
counts. Not the records: each read is gated again. See the joint recommendation.

---

## Coverage and limits

Read in depth: the kernel (`lib/server`), core orders, the write and read paths, all modules' server decisions, the module
system, the form kit, the feeds, the portals. Read in part or by script only: most Svelte pages of energy, transport,
workforce and the partner programme, order statistics, most tests, the seeds' bodies, wiki prose, most Rust files, the
importer. The counts come from scripts over the source and differ a little between reviewers, who drew their lines
differently. Nothing was run in the app; the two prototypes and the `workerd` probe are the only code that ran.

---

## Final challenge

**Have I only designed a cleaner version of today's system?** For documents, cards, the rule engine and most of the module
system: yes, and it says so there. Three things are a different model. A database handle that is the tenant and remembers
what passes through it. A status that nobody sets. An amount that becomes a fact. Each removes a question instead of
answering it better.

**Which problems did we accept as inevitable?** That someone must remember the tenant. That a mutation must describe itself.
That a page knows when it is old. That an order has "a status". That an invoice and its order must be kept in step.

**Where do we keep paying for what could be absorbed once?** At the statement (scope), at the save (before, after, way back)
and at the page (what I depend on). The statements behind all three pass one small function in
`src/lib/server/db/index.ts`.

**What would an exceptional architect see that I might have missed?** Perhaps that the guard specs were the clue all along.
Fifty-six of them, and for the two most important rules, scoped and logged, they can only refuse a wrong spelling: none
notices that the scope or the log entry is missing. What spelling can show is guarded; what only behaviour can show has to
wait for a place that sees behaviour.

**If I could make only one change:** the database handle. It turns the app's most important guarantee from a habit into a
property, it is the ground on which Undo everywhere and live pages without lists can stand, and it can be switched on next to
everything that exists. If the question is asked about the product and not the platform, the answer is the visit, and the
time for it is now.

---

## Appendix: the check on `workerd`

What the prototypes rest on was tried in a Durable Object with SQLite storage on the installed `workerd`
(1.20261012.1), with three small tables and two tenants:

| Check                                                                        | Result                                                                      |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| A CTE that shadows a table of the same name (`select * from main."order" …`) | accepted; a count without a `where` answers the tenant's rows only          |
| A join of two shadowed tables; another tenant's id                           | right rows; none                                                            |
| A shadowed table beside the query's own CTE                                  | right rows                                                                  |
| `update … where id in (select id from "order")` with another tenant's id     | changes nothing                                                             |
| Query plan                                                                   | `SEARCH main.order USING COVERING INDEX … (organization_id=? AND status=?)` |
| `rowid` in `returning`                                                       | works                                                                       |
| A parent and child put back out of order, with `defer_foreign_keys`          | works                                                                       |

Not tried: the app itself on `workerd` with either mechanism, and 500 records in one bulk change.
