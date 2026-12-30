# Write path: how anything in the system changes

Reviewed at `develop` f29e6e3c. Nothing in the repository was changed. "Observed" means read in the
code. "Inferred" is said where it applies. Counts come from a small TypeScript-AST script
(`analyze.mjs`, `classify.mjs`, `entries.mjs`, `logs.mjs`, `follow.mjs` in this folder) over 1,060
app files, without tests, seeds, generated files, wiki and `src/mobile`. The script follows calls
through imports, but not through extension points, so counts of what a write reaches are a lower bound.

## 1. How the slice really works

```
button -> form/command (gated set) -> service in server/ -> db.transaction
                                                              |- read the row, check rules (Refused / 404)
                                                              |- [refuseIfChanged(version)]
                                                              |- write rows
                                                              |- [save(orders.saving, ...)]  modules write theirs
                                                              |- recordActivity(before, after)  ---> activity
                                                              '- afterCommit: announce, mail, module events
        answer <- [getX().refresh()] [undo offer] <-----------'
other tabs  <- shell's one feed (liveFeed, feedFor) <- announceChange (in memory)
bells       <- rules in SQL over activity          edit version <- max(activity.id)
undo        <- undo_step + state JSON, or deletion_row (copied rows)
```

- **Concepts.** A _transaction_ (the unit of atomicity), an _activity entry_ (the unit of everything
  else), an _operation_ (a change that can be undone), a _deletion_ (rows kept 30 days), a _batch_.
- **State.** SQLite rows are the truth. `activity` is append-only, except `undoneAt`. The change bus
  is in memory (`changes.ts:77-104`). `material.stock` and `order.laborHours` are balances derived
  from other rows and maintained by one writer each.
- **Decision 1: the log is the hub.** `recordActivity()` diffs, inserts and announces
  (`activity/log.ts:128-178`). Edit versions (`version.ts`), the bells (`notifications/rules.ts`), the
  feeds and the test for whether a change can be undone (`undo/run.ts:120-132`) all read the entry.
- **Decision 2: one queue of writers.** Transactions take turns on both runtimes (`serialize.ts`,
  `durable.ts`). That makes "read, check, write" safe, and makes a watermark on `activity.id` valid.
- **Decision 3: modules join by save hooks** in core's transaction (`orders.saving`, `orders.units`).
- **Decision 4: deletes are real, and the rows are copied aside.** `captureRows()` follows the
  schema's foreign keys, so nine removals and the order delete get Undo and "Recently deleted"
  without code per type.

### Workflows traced

1. **A status in the orders list.** `status-cell.svelte` -> `setOrderStatus` ->
   `runOperation(orderStatus)` -> `transitionOrder(set)` -> `writeDecision` -> `saveOrderParts` ->
   `recordActivity` -> `runIn` reads the log back to see whether exactly one entry was made -> stores
   `undo_step` with a hand-made `OrderDecision` -> after commit: announce, reporter mail, automations
   -> `refreshRequested(getOrders, getOrderFacets)`. Other tabs hear it on the feed.
2. **The order form, with a failure halfway.** `updateOrder` -> `saveOrder` -> `beginOrderChange`
   (404, version, lifecycle) -> site, order, units (`orders.units`: checklists) -> `change.finish` ->
   materials' `changeLines()` -> `OrderStockShortage` becomes a `Refused` at
   `modules.materials.lines.N.quantity` -> the transaction rolls back, its after-commit callbacks are
   dropped with it, stored photos are discarded, `gated()` turns the refusal into the field's issue.
   This path is excellent.
3. **Completing in the field.** `completeWork` -> `completeJob` -> `transitionOrder(complete)` (the
   sign-off is written before the hooks, so they can read it) -> `signedMail(tx)` reads the
   attachments' data in the transaction and draws and sends after it -> the answer says whether the
   mail went out. A crash between commit and send loses the mail; nothing records that it was due.
4. **Issuing an invoice.** `issueInvoice` prices the draft again in the transaction, moves its orders
   with `transitionOrder(invoice)` (hooks and one entry each), then writes the invoice and its entry.

### The protocols

There are thirteen ways to change a record. The 213 `db.transaction(` calls divide as: 90 bare with
`recordActivity`, 40 `saveAndLog`, 15 `deleteAndLog`, 7 around an order transition, 33 that delegate
to something that logs below, 16 that write and log nothing, 11 that only read, 1 (`runOperation`)
that carries every undoable operation.

● owned by the helper, ◐ partly, ○ the caller's, – doesn't happen

| Protocol                                        | Tenant scope | 404 | Version        | Access     | Diff                           | Hooks          | Log                                                      | Announce               | Undo                        | Outside effects | Own refresh          |
| ----------------------------------------------- | ------------ | --- | -------------- | ---------- | ------------------------------ | -------------- | -------------------------------------------------------- | ---------------------- | --------------------------- | --------------- | -------------------- |
| 1. bare tx + `recordActivity`                   | ○            | ○   | ○ (17 call it) | ○          | ◐ if given both sides          | ○              | ○                                                        | ●                      | –                           | ○               | ○                    |
| 2. `saveAndLog`                                 | ●            | ○   | ●              | ◐          | ◐ child rows by hand (`after`) | –              | ●                                                        | ●                      | –                           | ○               | ○                    |
| 3. `deleteAndLog`                               | ●            | ○   | ○              | ○          | –                              | –              | ●                                                        | ●                      | –                           | ○               | ○                    |
| 4. `defineRemoval` (9)                          | ●            | ●   | –              | ○          | –                              | vote on return | ●                                                        | ●                      | ●                           | –               | ○                    |
| 5. `defineOperation` (5)                        | ○            | ○   | ○              | ○          | ○                              | ○              | ○                                                        | ●                      | ◐ state and inverse by hand | ○ says `Final`  | ○                    |
| 6. `transitionOrder` (9 verbs)                  | ●            | ●   | ○              | ●          | ●                              | ●              | ●                                                        | ●                      | – (needs 5 around it)       | ● reporter mail | ○ + `orderCommitted` |
| 7. `beginOrderChange`/`finish`                  | ●            | ●   | ●              | ○          | ◐ child rows by hand           | ●              | ●                                                        | ●                      | –                           | ●               | ○ + `orderCommitted` |
| 8. `createOrders`                               | ●            | ●   | –              | ○          | –                              | ●              | ●                                                        | ●                      | –                           | –               | ○                    |
| 9. `changeLines`                                | ●            | ●   | ○              | ○ `permit` | ●                              | –              | ●                                                        | ●                      | –                           | –               | ○ + `orderCommitted` |
| 10. `defineDocuments`, `defineTenantSettings`   | ●            | ●   | ●              | ●          | ●                              | –              | ●                                                        | ●                      | –                           | files ●         | ○                    |
| 11. writes that log nothing (16 tx)             | ○            | ○   | –              | ○          | –                              | –              | –                                                        | ○ (5 announce by hand) | –                           | ○               | ○                    |
| 12. better-auth, then `recordActivityAfter` (6) | lib          | lib | –              | ○          | ○                              | –              | ○ not atomic                                             | ●                      | –                           | ○               | ○                    |
| 13. `scripts/my24`, seeds                       | ○            | –   | –              | –          | –                              | –              | ○ seeds insert entries themselves; the importer has none | –                      | –                           | –               | –                    |

The gate is owned everywhere by the remote sets, which is why it isn't a column. By entry point: of
241 forms and commands that write, 229 log, 79 check a version, 55 reach the access registry, 22 offer
Undo, 26 mail. The rules that keep callers on the right protocol live in
`src/tests/unit/records.spec.ts`: a multi-line regular expression with a list of exceptions for about
20 files, and a list of dialogs that must post a version.

## 2. Repeated solutions

| Underlying problem                                                  | Implementations                                                                                                                                                                                                                                                                                                                                                                                                                                             | Shared                                                | Must stay different                            | Share instead                                                                                                                        | Goes away                                                                         | Risk                                                                                                      |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| **Remember the state before a change**                              | `captureRows` (`undo/rows.ts:124`); `OrderDecision`/`decisionOf` (`orders/server/lifecycle.ts`); `unitStatus`'s `{status}` (`equipment/server/operations.ts`); `before` for the diff in about 80 log calls; `lines: previous` (`purchasing/server/purchases.ts:245-259`), `equipmentIds` (`contracts/server/saving.ts:87-97`), `customerIds` (`automations.ts:149`), `checkpointIds` (`products.ts:215`); `previousSite`, `unitsBefore` (`order.remote.ts`) | Rows as they were                                     | Who may read them, how long they're kept       | Row images recorded by the transaction (opportunity 1)                                                                               | Three representations of one fact                                                 | See 1                                                                                                     |
| **A small tenant record with a dialog** (add, change, move, remove) | `equipment/server/categories.ts` and `automations/server/statuses.ts` are the same 130 lines with other names; also locations, sites, shop categories, places, suppliers, templates, points, zones, plans, options, supplier costs                                                                                                                                                                                                                          | Find or 404, unique name, position, save, log, remove | Blockers, derived values, keys other than `id` | `defineRecord()` (opportunity 2)                                                                                                     | `subject()` helpers (about 25), `refuseTakenName` (5, and 3 inline), 3 move loops | Too many options                                                                                          |
| **What a move tells the customer**                                  | `customerUpdate()` (`reporter-mail.ts`) in TypeScript; six `orders.customer*` rules in SQL (`notifications/rules.ts`). `docs/agents/orders.md:47`: "keep the two in step"                                                                                                                                                                                                                                                                                   | The same six categories                               | Channel                                        | Store `customerUpdate(move)`'s answer on the entry; the bell's rule reads it                                                         | Six SQL rules and the obligation                                                  | Past entries need the old rule for 30 days                                                                |
| **Tell the pages of an order that it was saved**                    | `orders.committed` with 18 calls of `orderCommitted()`; `refreshOnRecordChange`                                                                                                                                                                                                                                                                                                                                                                             | The feed announces the same change                    | Immediate or a moment later                    | The feed. The event has **one** listener (`invoices/server/index.ts:20`), whose card already follows the order (`invoice.svelte:22`) | The event, the calls, a rule in two docs                                          | The card needs a read time, as the coverage and checklist cards have, for the way back from the edit page |
| **Do something outside after a commit**                             | `afterCommit`, `mailAfterCommit`, `deliverMail` then a transaction (`invoices/server/mail.ts:49`), `emit`, the durable queue `automation_run` (`automations/server/engine.ts`)                                                                                                                                                                                                                                                                              | Due once the change is in                             | Whether the change waits for it                | One table of due effects (opportunity 4)                                                                                             | Three answers to "what if it crashes here?"                                       | At-least-once or at-most-once must be chosen per kind                                                     |
| **What outdates a query**                                           | 250 refreshes reached from write handlers, `refreshRequested`, 45 hand-written `types` lists, `undo.remote.ts`'s four queries, `watches`/`liveTypes` answered by 5 queries                                                                                                                                                                                                                                                                                  | A query's read set                                    | Throttling, own or another's change            | Opportunity 3                                                                                                                        | The lists                                                                         | Delivery to the browser                                                                                   |
| **Give a change back by a compensating row**                        | materials' ledger (`stock.ts`), the partner wallet (`wallet.ts`)                                                                                                                                                                                                                                                                                                                                                                                            | Append-only, signed, checked against a balance        | Lots with an expiry in the wallet              | A table policy "taken back by a counter-entry"                                                                                       | The special case in `orderDelete`'s undo                                          | Only two users: don't build a ledger framework                                                            |

## 3. Major opportunities

### 1. Let the transaction remember what it changed

**Observed.**

- Undo works for 22 of 203 office entry points that write. Every other one lacks it because someone
  has to write a `state`, an inverse and a registration, and "only core can register operations today"
  (`kit.md`). What Undo skips is what a person can't repair by hand: the edit forms.
- Deletes went the other way. They copy rows generically, and every `defineRemoval()` got Undo and
  30 days of recovery for free. The 15 `deleteAndLog` removals (sites, locations, documents, photos,
  time, points, components, docks, zones, plans, ...) have neither.
- Whether a change can be undone is worked out from the log: exactly one entry, or it's final
  (`run.ts:127-132`). So a change that logs more thoroughly loses Undo.
- The log can't see everything either. Checklists are created and dropped by a hook without an entry
  (`checklists/server/checklists.ts`). The plan says so itself: the count "catches a hook that does
  more than expected, not a write nobody logs".

**Root cause.** The transaction is the only place that sees every write, and it's the one place that
records nothing. So each consumer rebuilds "what changed" from what the caller chose to say.

**What was rejected before, and what's different.** The undo review rejected a row journal:
"it puts rows back without the domain's rules, refuses whenever a busy row (a material's stock) moved,
and adds generated triggers on 75 tables to two runtimes" (`docs/reviews/undo/fable.md`). It also said
form Undo needs "an optional capture and restore pair per module ... or generic row images".

- _Triggers_ aren't needed. All app writes go through drizzle's `tx.insert/update/delete`; the only
  raw `tx.run()` is in `undo/values.ts`. One wrapper sees them. (Triggers would run on a Durable
  Object: workerd's authorizer allows `CREATE TRIGGER`. But Cloudflare allows 32 arguments per SQL
  function, which `json_object()` over a wide table exceeds. I found no session extension exposed.)
- _Domain rules_: since then the deletes went live with exactly this, and `undo.restoring` lets a
  module refuse what came back.
- _Busy rows_: a table can say how its rows are taken back. `tenantTable()` already has one such
  policy, `fleeting`.

**I built it to check.** `spike.mjs` runs on the real schema and all migrations, in a scratch libsql
file. About 40 dense lines wrap `tx`, 16 more take a
change back. I replayed the statements of an order
form's save: another description and priority, a unit removed (with its draft checklist and points),
lines deleted and inserted again, one added, stock moved.

| Result                                                     |                                                                                                                                  |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Rows touched / really changed                              | 17 / 15: a line or site deleted and inserted again counts as an update or nothing                                                |
| After another order took 3 of the same material, then Undo | Every table equal, but for stock and its ledger, as intended: stock is 10 - 3 = 7, and the order's ledger adds up to what it was |
| The template-drift case                                    | The dropped checklist's points came back as they were stored, whatever its template says by now, with no code in checklists      |
| The same field changed since                               | Refused, naming table and column                                                                                                 |
| Statements                                                 | 15 became 39; 4 kB of JSON                                                                                                       |

Not tested: workerd, the services themselves (I replayed their statements), `insert ... select`, and
the partners' cross-tenant writes.

**Design.**

```ts
// #lib/server/change.ts: the only file that opens a transaction to write
function change<T>(work: (tx: Transaction) => Promise<T>, how?: {
	undo?: "offer" | "required";   // records images; without it only which rows were touched
	batch?: Batch;
}): Promise<T & { undo?: UndoOffer }>;

final(tx, "customer_told");          // said where the effect is, by core or a module

// columns.ts, beside `fleeting`
tenantTable("stock_movement", { ... }, extra, { takenBack: "counter-entry" });
// materials: contribute(takingBack, { stock_movement: (tx, row) => moveStock(tx, { ...row, quantity: -row.quantity }) })
```

- **Recording.** First image and last image per row, by the row's identity (`describe()` in `rows.ts`
  has it). A delete's cascades are followed by `captureRows()`'s walk.
- **Taking back.** In one transaction, with `defer_foreign_keys`: the record's newest entry must still
  be this change's (**kept as it is**, see below), each changed column must still hold what the change
  gave it, rows go back, ledgers get a counter-entry, then `undo.restoring` votes for each record.
- **Entries.** `activity` gets a `change_id`. All entries of a change are marked undone together, so
  the "exactly one entry" rule goes.
- **Existing operations** may keep an `undo` of their own. `defineOperation({ name, apply })` without
  one uses the images. That's the way to adopt this a step at a time.

**Before and after: Undo on editing a contract.** Today: impossible for a module. If it weren't: a
state type with the fields and the coverage, an inverse that deletes and inserts coverage, a name, a
line in core's `operations()` (core importing a module), a round-trip spec. After: `db.transaction(`
becomes `change(..., { undo: "offer" })` in `saveContract()`, and the page passes the offer to
`toastChange()`. The overlap rule already votes on `undo.restoring`.

**The hard cases.**

| Case                                                                                  | How it comes out                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Order form, parts and stock                                                           | Works, see the prototype. A shortage on the way back refuses with materials' own message, since the counter-entry goes through `moveStock()`                                                                            |
| Issuing an invoice                                                                    | `final(tx, "issued")`. Numbers without gaps are the domain's rule, not the mechanism's                                                                                                                                  |
| `changeLines()`                                                                       | Nothing changes in it. Its entries stay hand-written: they tell lines apart by material                                                                                                                                 |
| Completing in the field                                                               | Not offered. The images aren't recorded                                                                                                                                                                                 |
| Bulk                                                                                  | One change per record, one batch, as now. 500 records must be measured                                                                                                                                                  |
| Importer, seeds                                                                       | Write SQL of their own and stay outside, as now                                                                                                                                                                         |
| Assign an engineer, who then presses Start                                            | A check per column would let Undo take a live job away. That's why the newest-entry rule stays                                                                                                                          |
| An order shared with a partner (`partners/server/sync.ts` writes in the other tenant) | **The worst case.** Images of another tenant's rows mustn't be put back by this tenant. The four order operations keep their own `undo`, which runs `sync` again. Any other change that touched another tenant is final |
| Files                                                                                 | A change that lets go of a file must leave it to the sweep, as deletes do, not `discardFiles()` at once                                                                                                                 |

**What disappears.** In the end: `OrderDecision`, `decisionOf()`, `restoreDecision()`, three inverses,
the `state` column, `operations()` with its guard, `more_changed`, the rule that modules can't register,
and `captureRows()` as something callers call. That's 200 to 250 lines (estimate), less than the
mechanism adds at first. **The gain is reach, not size**: up to 182 office entry points that send no
mail could offer Undo, against 22, and 15 more kinds of removal could come back for 30 days.

**Trade-offs.** 2.6 times the statements for changes that offer Undo. A core mechanism whose bugs
write wrong data, so the round trip (`tenantDump()`) has to run over every change that offers it.
**Product decisions**: `docs/plans/undo.md` Q8 made Undo opt-in per mutation, and where it's offered
stays the owner's choice.

**Alternatives.**

- _A declarative `defineChange`_ for every mutation. 78 of about 200 log calls say something only the
  domain knows (a verb, a note), and `changeLines()`, `createOrders()` and `transitionOrder()` are
  called inside each other's transactions. An object per change would wrap functions that must stay
  functions. It fits small records only: opportunity 2.
- _Events for orders._ Lists filter and sort order columns in SQL, 130 tables refer to rows, and the
  importer and seeds write rows. All of that would need projections. The plans rejected it as
  "rewriting how every change is written", and I agree. What's worth taking is the row above on
  `customerUpdate()`.

**Confidence: high** that images at the `tx` give correct Undo here, **medium** on cost and on workerd.
What would raise it: the spike as a real `defineOperation` without `undo` for `unitStatus`, in workerd,
and 500 orders in bulk.

### 2. One definition per small record

**Observed.** `equipment/server/categories.ts` (150 lines) and `automations/server/statuses.ts` (134)
differ in names, messages and what blocks a removal. 24 files hold 40 `saveAndLog` transactions of 790
lines. Around each: the type and label repeated in every call, `version: undefined` written out on
creation, a `subject()` helper, a name check. What a record _is_ (its table, id, parent) is already
declared once for access (`rows()`, `partOf()`: 57 tables have a type), its words in `subjects`, its
label in `subject()`, its removal in `defineRemoval()`. The October review's "record registry"
(finding 7) was left open. This is its server half.

**Design.**

```ts
export const statuses = defineRecord({
	type: "progress_status", table: progressStatus, label: (row) => row.name,
	notFound: m.automations_status_not_found,
	uniqueName: m.automations_status_name_taken, ordered: true,
	inUse: async ({ id, name }, tx) => ..., referenced: m.automations_status_referenced,
});
// statuses.add(input), .change(id, input, version), .move(id, direction), .remove(id)
// statuses.saveIn(tx, { before, values, version }) inside a larger change
```

`check(tx, values, before)` may refuse. Anything more is a service that calls `saveIn()`.

**Least convenient cases.** `savePurchase()` (number, status guard, lines) uses `saveIn()` only.
Workforce's contract is keyed by engineer and year: `saveIn()` too. `savePlace()` fits with a `check`.
So about 10 to 12 services fit whole and the rest get the smaller call.

**What disappears.** Roughly 500 to 700 lines (estimate), about 25 `subject()` helpers, `type` and
`label` at 40 calls, `version: undefined`, and part of `records.spec.ts`'s regular expression.

**Trade-offs.** One more factory to learn, and a pull towards options. The rule: if it needs a sixth
option, call `saveIn()`. **Confidence: high** on the duplication, **medium-high** on the design:
`defineDocuments()` and `defineTenantSettings()` show the pattern holds here.

### 3. Separate what changed from what is said about it

**Observed: the log does four jobs, and they pull on each other.**

- _Audit distorted for the bell and feed._ Deleting an order logs a change of its engineer to nobody
  (`order-changes.ts:42-51`), creating one logs `before: { ...after, engineerId: null }`
  (`creation.ts:214`), and the generic logger knows an order's engineer fields (`revokedBy()`,
  `log.ts:110`). The rule is deliberate: a notification that needs more "gets it added to the entry".
- _Version depends on wording._ "A change of quantity alone must outdate the next editor too"
  (`purchases.ts:245`): four saves and the order form build a loggable copy of their child rows, and forgetting one means
  no entry, no announcement and no new version, silently.
- _Version counts what no form holds._ It takes `besidesForm`, `actionsWithoutEdit` and a special case
  for `order` (`version.ts:50`) to correct that. One type is already missing (section 7).
- _Not everything that changes is worth saying._ Six checklist commands log nothing, so nobody's page
  follows and no version moves. `liveTypes` and five hand-made `announceChange()` calls cover others.

**Design.** Once `change()` knows the touched rows, the facts follow from them: which records changed
(table to type and parent, from the access rules), so what to announce and whose version moves (one
small `record_version` table, written at commit). `recordActivity()` keeps the story: verb, note,
diff. A record that was touched and not spoken of gets a plain entry or none, by its type's policy.
About 123 of 201 log calls say only created, updated with a diff, or deleted, and could be derived
later.

**Trade-offs.** Only identities are needed for every write, not images, so it's cheap. But it moves
versions off a mechanism that works and is well tested. Notifications should stay rules over the log:
no fan-out and nothing to clean up. **Confidence: medium.** Do it after 1, starting with the announcement.

**What a query shows.** The same facts answer "which queries does this outdate?". Nobody knows today:
45 pages list types by hand, and by static reading 33 leave out a type their query reads. Some are
covered by a parent's announcement, and some may be left out on purpose to refresh less. Three are
visible: the engineers' list and both customers' lists show open orders and follow only `engineer` or
`customer` (`engineers.remote.ts:33-58`, `customers.remote.ts:36-63`). Five queries already answer
their own `watches` or `liveTypes`, which is the right owner. Both sides can be derived at places that
exist: the tables a query reads from the `db` logger inside `gated()`, the ones written from the
change. What's missing is getting the read set to the browser, which SvelteKit has no channel for. So
first **check** rather than derive: in tests, a query that reads a type its followers don't list fails,
unless the omission is declared.

### 4. A table for effects that are due

**Observed.** The escrow plan made an outbox wait for "the first change that sends something". Since
then: reporter mail, signed work orders, purchases, quotations and automations. Each decides for itself
what a crash means. Automations built the durable version (`automation_run`: queued, claimed, "never
retry a possible delivery"). `mailAfterCommit()` forgets. Invoices send first and record after, on
purpose ("an invoice is shared once it was sent", `kit.md`), so a refusal or crash in between leaves a
mail nobody knows of.

**Design.** `due(tx, { kind, payload, notBefore })` writes a row; the commit starts it; the daily run
and the next start pick up what's left; each kind says whether it may be retried. A change with a due
effect stays undoable until it's sent: Undo deletes the row. `customer_told` then goes, which is the
slip where Undo is worth most (a planner cancels a reported order by mistake).

**Trade-offs.** Holding a mail for 30 seconds is a **product decision**, and later mails about the
same order must keep their order, as the undo review showed. The Durable Object has no alarm for this
yet, only the cron's `/_ops/tick`. **Confidence: medium.** Generalise `automation_run` rather than start afresh.

### 5. Make `db` the running transaction (small, first)

**Observed.** On Cloudflare a transaction gets the database itself (`durable.ts`: `work(database)`), so
a read through `db` inside it sees its writes. On libsql, where development and all specs run, `db` is
another connection and sees the state before. 99 of 213 transactions can reach such a read, most
through the access registry (`access/rules.ts:121`). So tests and production can disagree, and nothing
says when. 349 lines pass a `tx` or `runner` along.

**Design.** Keep the running `tx` in the `AsyncLocalStorage` that `serialize.ts` already has, and let
`db`'s proxy answer it. A few lines. Then Node behaves as production, `change()` can wrap in one place,
and passing `tx` becomes a choice.

**Trade-offs.** Less explicit. Keep `tx` parameters where they say "call me in a transaction". I found
no wrong result caused by the difference, only the possibility. **Confidence: high** on the fact,
**medium-high** on the change.

**Order:** 5, then 1 (engine, `unitStatus`, contracts, the order form), then 2, then 3. 4 stands alone.
Removing `orders.committed` can be done today.

## 4. What is excellent

- **`Refused` and `gated()`.** One way to refuse, thrown, rolled back, on the right field, also from a
  module's part. 235 uses.
- **`transitionOrder()` and its table.** One row per move, and buttons and server derive from it.
- **`captureRows()`/`restoreRows()`.** The best idea in the slice: ask the schema, not the developer.
  Opportunity 1 is this idea applied to every write.
- **`afterCommit()`** bound to the outermost transaction, and dropped with it.
- **One queue of writers**, which removes a class of races.
- **The check on save**, with the versions read before the record, and a refusal that names who and what.
- **`changeLines()`**: a deep module. Callers say who may, at what price and where the fields are.
- **`moveOrderStock()` asks the ledger what an order holds** instead of trusting the last status, so it
  repairs itself after materials was off.
- **Notifications worked out from the log.** No fan-out, no cleanup.
- **`tenantDump()` round trips.** The test that makes opportunity 1 safe to build.

## 5. The radical question

I'd make **a change** the thing the system stores: who, when, why, and the rows before and after,
recorded by the transaction and not by its author. Undo, "Recently deleted", edit versions, live
updates and the plain part of the log would be readings of it. Code would only add what the machine
can't know: the verb, the note, "this can't be taken back".

The problem everyone treats as given is that **each mutation must describe itself**: `before`, `after`,
the children it replaced, what it might have outdated, how to reverse it. About 200 log calls, 45 type
lists, six operations, a guard spec and much of `kit.md` exist to get that description right. The
database knew all along. Not events instead of rows: rows, and a transaction that remembers.

## 6. What I read and what I didn't

- **In full or nearly:** `save`, `records`, `refused`, `remote-functions`, `forms`, `changes`, `live`,
  `undo/*`, `activity/{log,version,standing}`, `lists/bulk`, `db/{index,serialize,durable}`,
  `orders/server/{lifecycle,operations,order-changes,creation,units,hooks,field}`, `order.remote.ts`,
  `notifications/rules`, `mail/deliver`; materials' lines and stock, automations' engine and statuses,
  partners' sync, categories, suppliers, `scripts/my24/import.ts`.
- **In part:** invoices, purchasing, contracts, checklists, condition, quotations, workforce, parts-shop,
  the wallet, `files/documents.ts`, the plans named in my brief, the undo reviews.
- **Only through the script:** energy, docks, transport, trips, maintenance, map, schedule, `push/`, most
  `.svelte` files. The classification rests on call names; I checked the unlogged and read-only groups
  by hand, not all 213.
- **Not run:** the app, its tests, anything in workerd.

## 7. Bugs met on the way

Both by reading, not reproduced.

1. **An automation makes Undo of an order's status fail every time.** An automation waiting for a
   status runs right after the commit (`automations/server/engine.ts:164-172`) and logs an
   `order_progress` (`progress.ts:67`) or `automation_run` entry with the order as parent. Neither type
   is `besidesForm` (`automations/activity.ts:43-45`), so `newestEntry()` finds a newer entry and Undo
   answers "changed since", though the toast offered it. The same entries outdate an open order form.
2. **A status that makes an automation mail can still be undone.** An automation that only mails logs
   nothing, `orders.status` says the change can be undone unless a customer reported it, and nothing
   lets the module say otherwise. The kit's rule is "Send nothing outside the app, or return a `Final`
   reason". The mail is out and Undo goes through.

---

## Appendix: the prototype of a transaction that remembers

Ran with `node`; it builds its own database from the migrations in `drizzle/` (`file` is a scratch path).

```js
// Prototype: record row images at the one `tx`, on the real schema and migrations.
import { createRequire } from "node:module";
import fs from "node:fs";
const root = "<checkout>/";
const require = createRequire(root + "package.json");
const core = await import(root + "src/lib/server/db/schema.ts");
const mods = await import(root + "src/lib/server/db/modules.gen.ts");
const { drizzle } = await import(require.resolve("drizzle-orm/libsql"));
const { createClient } = await import(require.resolve("@libsql/client"));
const { sql, eq, and, is, getTableName, getTableColumns } = await import(
	require.resolve("drizzle-orm")
);
const { getTableConfig, SQLiteTable } = await import(require.resolve("drizzle-orm/sqlite-core"));
const file = "<scratch>/spike.db";
for (const s of ["", "-wal", "-shm"]) fs.rmSync(file + s, { force: true });
const client = createClient({ url: "file:" + file });
for (const f of fs
	.readdirSync(root + "drizzle")
	.filter((f) => f.endsWith(".sql"))
	.sort())
	for (const st of fs.readFileSync(root + "drizzle/" + f, "utf8").split("--> statement-breakpoint"))
		if (st.trim())
			await client.execute(st).catch((e) => {
				throw new Error(f + ": " + e.message);
			});
let statements = 0;
const db = drizzle(client, {
	schema: { ...core, ...mods },
	logger: {
		logQuery() {
			statements++;
		},
	},
});

// ---- the mechanism (about 90 lines) ----
const tables = Object.values({ ...core, ...mods }).filter((t) => is(t, SQLiteTable));
const byName = new Map(tables.map((t) => [getTableName(t), t]));
const children = new Map();
for (const t of tables)
	for (const fk of getTableConfig(t).foreignKeys) {
		const r = fk.reference();
		if (fk.onDelete === "cascade" || fk.onDelete === "set null")
			children.set(r.foreignTable, [
				...(children.get(r.foreignTable) ?? []),
				{ child: t, ...r, action: fk.onDelete },
			]);
	}
const col = (c) => sql.identifier(c.name);
class Journal {
	rows = new Map();
	note(table, rowid, before, after) {
		const k = getTableName(table) + "/" + rowid;
		const had = this.rows.get(k);
		if (had) had.after = after;
		else this.rows.set(k, { table: getTableName(table), rowid, before, after });
	}
	net() {
		return [...this.rows.values()].filter(
			(r) => JSON.stringify(r.before) !== JSON.stringify(r.after),
		);
	}
}
const byRowids = (tx, table, ids) =>
	tx.all(
		sql`select rowid as _rowid, * from ${table} where rowid in (select value from json_each(${JSON.stringify(ids)}))`,
	);
const split = ({ _rowid, ...values }) => [_rowid, values];
function record(tx, journal) {
	const wrapWrite = (kind, table, q, upsert) => {
		const run = q.execute.bind(q);
		q.execute = async () => {
			const { config } = q;
			const before = new Map();
			if (kind !== "insert")
				for (const r of await tx.all(
					sql`select rowid as _rowid, * from ${table}${config.where ? sql` where ${config.where}` : sql``}`,
				))
					before.set(...split(r));
			else if (upsert.target)
				for (const v of config.values)
					for (const r of await tx.all(
						sql`select rowid as _rowid, * from ${table} where ${and(
							...upsert.target.map((c) => {
								const [key] = Object.entries(getTableColumns(table)).find(([, x]) => x === c);
								return sql`${c} = ${v[key]}`;
							}),
						)}`,
					))
						before.set(...split(r));
			if (kind === "delete") {
				for (const [id, v] of before) journal.note(table, id, v, null);
				let level = [[table, [...before.values()]]];
				while (level.length) {
					const next = [];
					for (const [parent, rows] of level)
						for (const l of children.get(parent) ?? []) {
							const keys = JSON.stringify(rows.map((v) => l.foreignColumns.map((c) => v[c.name])));
							if (!rows.length) continue;
							const found = await tx.all(
								sql`select found.rowid as _rowid, found.* from json_each(${keys}) as parent cross join ${l.child} as found on ${sql.join(
									l.columns.map(
										(c, i) => sql`found.${col(c)} = parent.value ->> ${sql.raw(String(i))}`,
									),
									sql` and `,
								)}`,
							);
							for (const r of found) {
								const [id, v] = split(r);
								journal.note(
									l.child,
									id,
									v,
									l.action === "cascade"
										? null
										: { ...v, ...Object.fromEntries(l.columns.map((c) => [c.name, null])) },
								);
							}
							if (l.action === "cascade" && found.length) next.push([l.child, found]);
						}
					level = next;
				}
				return run();
			}
			const own = config.returning;
			config.returning = [...(own ?? []), { path: ["_rowid"], field: sql`rowid`.mapWith(Number) }];
			const out = await q.all();
			const ids = out.map((r) => r._rowid);
			for (const r of await byRowids(tx, table, ids)) {
				const [id, v] = split(r);
				journal.note(table, id, before.get(id) ?? null, v);
			}
			return own ? out.map(({ _rowid, ...r }) => r) : { rowsAffected: ids.length };
		};
		return q;
	};
	return new Proxy(tx, {
		get(t, p) {
			if (p === "delete") return (table) => wrapWrite("delete", table, t.delete(table), {});
			if (p === "update")
				return (table) => {
					const b = t.update(table);
					return { set: (v) => wrapWrite("update", table, b.set(v), {}) };
				};
			if (p === "insert")
				return (table) => {
					const b = t.insert(table);
					const up = {};
					const w = (q) => {
						const o = q.onConflictDoUpdate.bind(q);
						q.onConflictDoUpdate = (c) => {
							up.target = [c.target].flat();
							return o(c);
						};
						return wrapWrite("insert", table, q, up);
					};
					return { values: (v) => w(b.values(v)), select: (s) => w(b.select(s)) };
				};
			const v = Reflect.get(t, p, t);
			return typeof v === "function" ? v.bind(t) : v;
		},
	});
}
/** What a table's rows are when a change is taken back; the default puts the row back. */
const policy = {
	stock_movement: {
		ledger: (v) => ({
			...v,
			id: undefined,
			quantity: -v.quantity,
			kind: v.quantity < 0 ? "return" : "consumption",
		}),
	},
	material: { counters: ["stock"] },
};
class Conflict extends Error {}
async function revert(tx, net) {
	await tx.run(sql`pragma defer_foreign_keys=on`);
	for (const { table: name, rowid, before, after } of net.toReversed()) {
		const table = byName.get(name);
		const p = policy[name] ?? {};
		const put = (v) => {
			const e = Object.entries(v).filter(([, x]) => x !== undefined);
			return tx.run(
				sql`insert into ${table} (${sql.join(
					e.map(([k]) => sql.identifier(k)),
					sql`, `,
				)}) values (${sql.join(
					e.map(([, x]) => sql`${x}`),
					sql`, `,
				)})`,
			);
		};
		const [now] = (await byRowids(tx, table, [rowid])).map((r) => split(r)[1]);
		if (!before) {
			if (p.ledger) {
				await put(p.ledger(after));
				continue;
			}
			if (JSON.stringify(now) !== JSON.stringify(after))
				throw new Conflict(name + " changed since");
			await tx.run(sql`delete from ${table} where rowid = ${rowid}`);
			continue;
		}
		if (!after) {
			if (now) throw new Conflict(name + " is there again");
			await put(before);
			continue;
		}
		const fields = Object.keys(before).filter((k) => before[k] !== after[k]);
		const counters = p.counters ?? [];
		if (!now || fields.some((k) => !counters.includes(k) && now[k] !== after[k]))
			throw new Conflict(name + "." + fields.find((k) => now?.[k] !== after[k]) + " changed since");
		await tx.run(
			sql`update ${table} set ${sql.join(
				fields.map((k) =>
					counters.includes(k)
						? sql`${sql.identifier(k)} = ${sql.identifier(k)} + ${before[k] - after[k]}`
						: sql`${sql.identifier(k)} = ${before[k]}`,
				),
				sql`, `,
			)} where rowid = ${rowid}`,
		);
	}
}
// ---- fixture, through the raw driver ----
const x = (q, ...a) => client.execute({ sql: q, args: a });
const cols = async (t) =>
	(await x(`select name, "notnull" n, dflt_value d, pk, type from pragma_table_info('${t}')`)).rows;
async function put(t, v) {
	const all = { ...v };
	for (const c of await cols(t))
		if (c.n && c.d === null && !(c.name in all) && !(c.pk && c.type.toLowerCase() === "integer"))
			all[c.name] = c.type.toLowerCase() === "text" ? "x" : 1;
	const k = Object.keys(all);
	await x(
		`insert into "${t}" (${k.map((c) => `"${c}"`)}) values (${k.map(() => "?")})`,
		...Object.values(all),
	);
}
const o = { organization_id: "north" };
await put("organization", { id: "north", name: "North", slug: "north" });
await put("customer", { ...o, id: 1, code: "C1", name: "Client" });
await put("customer_site", { ...o, id: 1, customer_id: 1, name: "Site" });
await put("equipment_category", { ...o, id: 1, name: "Doors" });
for (const id of [1, 2])
	await put("equipment", {
		...o,
		id,
		customer_id: 1,
		site_id: 1,
		category_id: 1,
		serial_number: "S" + id,
		status: "operational",
	});
await put("order", {
	...o,
	id: 1,
	number: "ORD-1",
	customer_id: 1,
	status: "scheduled",
	type: "maintenance",
	priority: "normal",
	description: "Before",
});
await put("order_site", { ...o, order_id: 1, customer_id: 1, site_id: 1 });
for (const [i, id] of [1, 2].entries())
	await put("order_unit", { ...o, order_id: 1, customer_id: 1, equipment_id: id, position: i });
await put("checklist_template", { ...o, id: 1, name: "Yearly", archived: 0 });
await put("checklist", {
	...o,
	id: 1,
	order_id: 1,
	equipment_id: 2,
	template_id: 1,
	name: "Yearly",
	kind: "maintenance",
	status: "draft",
});
for (const id of [1, 2, 3])
	await put("checklist_result", {
		...o,
		id,
		checklist_id: 1,
		text: "Yesterday's point " + id,
		position: id,
	});
for (const [id, stock] of [
	[1, 10],
	[2, 5],
	[3, 8],
])
	await put("material", {
		...o,
		id,
		sku: "M" + id,
		name: "M" + id,
		unit: "piece",
		unit_price: 100 * id,
		stock,
	});
for (const [id, q] of [
	[1, 2],
	[2, 1],
]) {
	await put("order_line", { ...o, id, order_id: 1, material_id: id, quantity: q, unit_price: 90 });
	await put("stock_movement", {
		...o,
		id,
		material_id: id,
		quantity: -q,
		kind: "consumption",
		order_id: 1,
		user_id: null,
	});
}
const dump = async () => {
	const d = {};
	for (const t of byName.keys())
		d[t] = (await x(`select * from "${t}"`)).rows.map((r) => JSON.stringify({ ...r }));
	return d;
};
const differ = (a, b) =>
	Object.keys(a).filter((t) => JSON.stringify(a[t].toSorted()) !== JSON.stringify(b[t].toSorted()));

// ---- the order form's save, statement for statement (saveOrder, setOrderUnits, syncChecklists, replaceLines, moveStock) ----
const { order, orderSite, orderUnit } = core;
const { orderLine, stockMovement, material, checklist } = mods;
async function save(tx) {
	await tx
		.delete(orderSite)
		.where(eq(orderSite.orderId, 1))
		.returning({ siteId: orderSite.siteId });
	await tx.update(order).set({ description: "After", priority: "high" }).where(eq(order.id, 1));
	await tx
		.update(orderUnit)
		.set({ position: sql`-1 - ${orderUnit.position}` })
		.where(eq(orderUnit.orderId, 1));
	await tx.delete(checklist).where(eq(checklist.equipmentId, 2)); // the unit it loses, its draft and points
	await tx.delete(orderUnit).where(and(eq(orderUnit.orderId, 1), eq(orderUnit.equipmentId, 2)));
	await tx
		.update(orderUnit)
		.set({ position: 0 })
		.where(and(eq(orderUnit.orderId, 1), eq(orderUnit.equipmentId, 1)));
	await tx
		.insert(orderSite)
		.values({ organizationId: "north", orderId: 1, customerId: 1, siteId: 1 });
	await tx.delete(orderLine).where(eq(orderLine.orderId, 1));
	await tx
		.insert(orderLine)
		.values(
			[
				{ id: 1, organizationId: "north", orderId: 1, materialId: 1, quantity: 4, unitPrice: 90 },
				{
					id: undefined,
					organizationId: "north",
					orderId: 1,
					materialId: 3,
					quantity: 1,
					unitPrice: 300,
				},
			].map((l) => l),
		)
		.returning({ id: orderLine.id });
	for (const [materialId, q, stock] of [
		[2, 1, 6],
		[1, -2, 8],
		[3, -1, 7],
	]) {
		await tx
			.insert(stockMovement)
			.values({
				organizationId: "north",
				materialId,
				quantity: q,
				kind: q > 0 ? "return" : "consumption",
				orderId: 1,
				userId: null,
			})
			.returning({ id: stockMovement.id });
		await tx.update(material).set({ stock }).where(eq(material.id, materialId));
	}
}
const start = await dump();
statements = 0;
await db
	.transaction(async (tx) => {
		await save(tx);
		tx.rollback();
	})
	.catch(() => {});
const plain = statements;
statements = 0;
const journal = new Journal();
const t0 = performance.now();
await db.transaction((tx) => save(record(tx, journal)));
const ms = performance.now() - t0;
const net = journal.net();
console.log("statements: plain", plain, "recorded", statements, "ms", ms.toFixed(1));
console.log("net rows", net.length, "of", journal.rows.size, "touched");
for (const r of net)
	console.log(
		" ",
		r.table,
		r.rowid,
		!r.before
			? "inserted"
			: !r.after
				? "deleted"
				: "updated " +
					Object.keys(r.before)
						.filter((k) => r.before[k] !== r.after[k])
						.map((k) => `${k}: ${r.before[k]} -> ${r.after[k]}`)
						.join(", "),
	);
console.log("json bytes", JSON.stringify(net).length);
await x("update material set stock = stock - 3 where id = 1"); // a busy row: another order took three meanwhile
await db.transaction((tx) => revert(tx, net));
const end = await dump();
console.log("tables that differ after undo:", differ(start, end));
console.log(
	"stock now",
	(await x("select id, stock from material")).rows.map((r) => r.id + "=" + r.stock).join(" "),
	"(was 1=10 2=5 3=8, minus the 3 taken)",
);
console.log(
	"ledger per material on the order",
	(
		await x(
			"select material_id m, -sum(quantity) q from stock_movement where order_id=1 group by 1",
		)
	).rows
		.map((r) => r.m + ":" + r.q)
		.join(" "),
);
// a real conflict: the same field changed since
const j2 = new Journal();
await db.transaction((tx) =>
	record(tx, j2).update(order).set({ priority: "low" }).where(eq(order.id, 1)),
);
await x("update 'order' set priority='urgent' where id=1");
console.log(
	await db
		.transaction((tx) => revert(tx, j2.net()))
		.then(
			() => "undone",
			(e) => "refused: " + e.message,
		),
);
const j3 = new Journal();
await db.transaction((tx) =>
	record(tx, j3).update(order).set({ priority: "low" }).where(eq(order.id, 1)),
);
await x("update 'order' set description='note' where id=1");
console.log(
	await db
		.transaction((tx) => revert(tx, j3.net()))
		.then(
			() => "undone beside another field's change",
			(e) => "refused: " + e.message,
		),
);
```
