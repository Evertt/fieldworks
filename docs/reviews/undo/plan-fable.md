# Review of `docs/plans/undo-groundwork.md` (Fable)

## Verdict

The plan delivers the settled scope and its three central choices hold up in the code: deletes that
really delete with rows kept aside, one version number for undo and forms, and `restoreDecision()`
for status, engineer and appointment. It is not ready to hand to an implementer as written. One
finding can make the check on save pass exactly when it should refuse (1). Five more leave the
result wrong or the work ambiguous (2 to 7). The escrow table has one false row and a few things
built ahead of use (8, 9).

Kept-aside rows are better than hiding, and I checked that against my own earlier doubt about
restoring rows without the domain's rules. For a delete the rule is the cascade, which the schema
states. A bug in the copy costs a refused or incomplete undo for 35 seconds. A bug in hiding leaks
deleted records into reads for as long as nobody notices.

Checked against the snapshot at `a2fad913` (paths under `src/` unless said) and `develop` as it is
now, `62e91c13`, which already has `salvo-connect-demo` merged. "Verified" means I read the code
named. "Inferred" means I reasoned from it without running anything.

## Blocker

### 1. The form's version must not follow the record's query

`RecordForm` renders the hidden id from the live `record` prop
(`lib/components/form/record-form.svelte:61-63`), and the edit page's record is
`$derived(await getOrder(params.number))` (`routes/(app)/orders/[number]/edit/+page.svelte:17`).
A hidden `version` written the same way updates whenever that query refreshes, while what was typed
stays. The save then carries the newest version with old values and passes. The page only starts
the form afresh on the notice's reload (`loaded++`, same file `:20, :37`).

When does the query refresh without that? Verified: any command or form elsewhere in the tab that
refreshes `getOrder`. Inferred, and the case that matters: a remote form's submission refreshing
the page's queries. If a refused save refreshes `getOrder`, the second click on Save passes. The
plan's Review Focus 2 covers back and forward only.

**Change Task 1:** after "`versionSql()` goes in the same statement…" add: "The form takes the
version once, when its fields are seeded, and keeps it until the form is started afresh
(`{#key}`): it is not bound to the query's current value." Add to Step 1 or Step 5: "a refused
save, then Save again without reloading: refused again" and "the record's query refreshes while
the form is open: the form still posts the version it was seeded with".

## Important

### 2. Six readers of the log aren't told about undone entries

The plan changes the bell and the history card (Task 2, Task 3). Verified: `from(activity)` is read
in eight files. Besides `server/activity/feed.ts` and `server/notifications/notifications.ts`:
`components/activity/activity.remote.ts`, `equipment/server/timeline.ts`,
`modules/condition/server/history.ts`, `modules/docks/board/board.remote.ts`,
`routes/(customer)/portal/client.remote.ts` and
`routes/(customer)/portal/orders/[number]/timeline.ts`. Most filter on actions the undoable
operations don't log (`departed`, `completed`, `created`), so the damage today is probably small. I
didn't trace each. Two of them are modules', and the constraint says a module does nothing.

**Change Task 2:** add a step: "List every `from(activity)` in `src`. For each, write down whether
an undone entry and an `undone` entry may show, and add the filter where not. A guard spec holds
the list, so a new reader has to answer the question." Name the six files.

### 3. Parts block forms that never save them, and only a module can stop that

"A new part blocks until someone marks it `independent`" (Decisions). Verified: entries with a core
record as parent come from condition (components, conditions), maintenance (plans, orders), docks,
parts-shop, the partner programme and checklists, beside core's own. Their subject types are the
modules'. So a unit's form is refused after a component was scored, until the condition module
marks its type. That is a module declaring something for core's check, which Global Constraints
forbids, and Task 1 lists only core types.

Verified: only the order form has module parts (`defineFormSlot` is used for `orders.form` only),
and only the order's undo runs hooks that read parts.

**Change "One rule for 'changed since'":** "For an order (its form, `orders.status`,
`orders.assign`, `orders.plan`), the version counts entries as subject or parent. For a customer,
an engineer and a unit, as subject only: their forms and `equipment.status` write no parts." Then
`independent` is needed on core's order parts only (`order_photo`), and no module is asked for
anything.

### 4. What a hook did at a delete isn't in the copy, and nothing checks the hook set at undo

Verified: the materials hook, at a delete, returns the stock and then clears `order_id` on every
movement of the order by hand (`modules/materials/server/lines.ts:218-222`). The foreign key is
`no action` (`modules/materials/server/schema.ts:79`), so `captureRows()` never sees those rows.
After an undo the order holds new movements and its earlier ones stay detached for good. I traced
the sums: stock and the order's holding come out right, because the undo's hook takes again from
an empty ledger. The plan's "a return and a new take" understates it: the order's stock history
before the delete is gone from the order.

Two consequences the plan should state:

- The spec "with materials switched off at the delete, the lines come back too" (Task 6) only
  passes for an order that never took stock. With movements, the delete itself fails on that key
  and is refused as referenced, as on `develop` today.
- Materials on at the delete and off at the undo: lines are back, no stock is taken, and nothing
  refuses. Module changes are logged under settings (`routes/(app)/settings/settings.remote.ts`),
  not on the order, so the version doesn't move.

**Change Task 6:** state the detached movements under "Costs, accepted". Fix the fixture of the
module-off case to a quote. Add to `undoToken()` in Task 2: "refused when the tenant's modules
changed since the step" (compare the enabled set stored with the step, one text column). Add a
guard spec: the contributors to `orders.saving` and `orders.units` are a listed set; a new one
fails until the round-trip fixtures cover it. That is core's list, no module registers anything.

### 5. "Read and write raw driver values" needs the exact calls, on both drivers

Verified: nothing in `lib/server` runs raw `sql` through `.all()` or `.run()` today, so this is the
first code to depend on how libsql and the Durable Object return raw rows. Verified: custom
columns convert on the way in (`moment`, `momentMs`, `day` in `server/db/columns.ts:226-250`), so
`tx.insert(table).values(raw)` would convert stored seconds a second time. Restore has to be raw
SQL too, at 100 bound values a statement: an `order` row is one statement, not a batch. Inferred:
no blob columns exist (none found), so JSON holds every value.

**Change Task 5:** name the calls for reading and inserting, say "never `tx.insert(table)` for a
kept row", and make the first spec step "one row of each column type (moment, momentMs, day,
boolean, real, json text, null) survives capture and restore on libsql and on the Durable Object's
SQLite", before anything else is built on it.

### 6. Task 5's first spec is too wide to finish

"For every table with an `id` and something that cascades from it … a table without a seeded row
is named in the failure" asks for fixtures in every such table of 12 modules, for an engine this
plan uses on two roots.

**Change Step 1:** "for every table in the closure of `order` and of `equipment` (cascade and set
null, the modules' included)". Add a guard spec that computes the two closures from the schema and
fails when a table enters one without a fixture. Verified closure of `order` today, for the
fixture: `order_unit` and four more core tables (`schema/orders.ts:88-234`), `order_line`,
`order_classification`, a docks table, `checklist` through `order_unit`'s two columns
(`modules/checklists/server/schema.ts:169-172`) and `checklist_result`; cleared in energy,
condition and maintenance. `captureRows()` must handle a key of several columns and a table
without `id`; say so.

### 7. Gaps an implementer will trip over

- **Task 2 before Task 3:** Task 2's spec expects `undo: { token, records }` in the bulk answer,
  but `BulkResult.undo` is added in Task 3. Move that line to Task 2.
- **Refusals inside `runOperation()`:** today's deletes wrap their transaction in
  `refuseIfReferenced()` (`orders/server/order-changes.ts`, `equipment/server/equipment.ts`).
  `runOperation()` owns the transaction now. Say where a foreign-key error becomes a `Refused`,
  and that a 404 still counts as missing in a bulk result.
- **Task 7's callers:** `plan` is also called through `orders/server/proposals.ts` (from
  `salvo-connect-demo`, verified on `develop`) and inside `accept`
  (`orders/server/lifecycle.ts:122`). Neither is listed.
- **The board after an undo:** the `undo` command is core's and can't refresh the schedule
  module's `getSchedule`. Say the board's toast passes it in `updates`.
- **Task 4, Step 1:** "a pair that can't pass becomes `undoable: false`, with a comment" lets the
  scope shrink unseen. Add: "and is reported in the task's summary".
- **Vague paths:** "`src/lib/customers/`, `src/lib/engineers/`" and "the portal access type"
  (it is `portal_contact`, `lib/activity/subjects.ts:325`).
- **Stale base:** `develop` is at `62e91c13`. Migrations there end at `0042` and `0034`.

### 8. "How escrow fits later": one row is false, two are optimistic

- **"A record's entries go back together: Done, a step is a whole transaction."** False. A change
  that logs more than one entry gets no step at all ("What isn't offered"), `undo_step` holds one
  `entryId`, and `undoToken()` logs "the entry's changes the other way round". Several entries
  need a list of entries, a version compared with the newest of them, and an `undone` entry each.
  **Small change now:** call the column `lastEntryId` and compare the version with it, and let
  `undoToken()` mark "the step's entries" by a range (`firstEntryId` to `lastEntryId`: one
  transaction's ids are consecutive, which the one-writer argument already relies on). The offer
  rule stays "exactly one" until a module operation needs more. Otherwise correct the row to "Still
  to build".
- **"A change that waits": `apply` uses only tenant, user, time zone and language.** Not true of
  the status and plan operations: `transitionOrder()` calls `tellReporter()`, which reads
  `getRequestEvent().url.origin` (`orders/server/reporter-mail.ts:69`). Fine in a request, and a
  rolled-back try drops the mail. A commit from a timer has no request. Add it under "Still to
  build", or say in Global Constraints that the origin is the one exception.
- **"Modules' own undo: a collector beside the core's list."** Also needed: the `undo` command's
  refresh per type, which names core's queries. Add it.
- **Missing, and cheap now:** an operation's input is stored and replayed later in escrow, across
  a deploy. Give `defineOperation()` the input's valibot schema now and have the remote command
  validate with it, so escrow has one place to check a stored input. Adding it later means
  touching every operation.

### 9. Built ahead of its use

The plan says nothing is. Three things are:

- `runOperation(…, { at })` and "`set` takes an optional `at`" (Task 4). Nothing in this plan
  passes a moment. Keep `at` in `apply`'s signature, which costs nothing, and drop the change to
  `set` and the constraint "never from the clock" until escrow.
- Task 7's change of `plan` from a day and a time to `scheduledFor`, "so it means the same whoever
  runs it later". A day and a time are JSON already. It touches the form's field errors, the
  dialog, the board, `acceptance.remote.ts` and `proposals.ts` for a reason that is escrow's.
- Ten minutes of kept steps for a 35-second window. Delete at the window plus a margin; less data
  of deleted records lying about, and see finding 11.

## Minor

### 10. "Exactly one entry" proves less than the plan says

It detects a second logged change, soundly: verified that writes queue behind a running
transaction (`server/db/serialize.ts`, the proxied `execute`). It can't see an unlogged write,
which is how the old order-form undo went wrong. What makes these operations whole is the
round-trip dump. **Change the wording** in Task 2 from a test that the change is undoable to "a
change that logged anything else is not offered", and rely on finding 4's guard for hooks.

### 11. Numbers stay reserved longer than undo lasts

`nextNumber()` counts kept rows, and rows are kept ten minutes. A number freed by a delete is
skipped for ten minutes and reused after. Harmless, but arbitrary; fixed by finding 9's shorter
retention. Verified: ids are `AUTOINCREMENT` (`server/db/columns.ts:52`), so a restored id can't
have been reused. Worth one sentence in Decisions, since the design depends on it.

### 12. `restoreDecision()` is a second writer of an order's status

Verified: no guard spec forbids it, and nothing `transitionOrder()` does besides the columns, the
hooks, the entry and the mail is skipped for a `set` or a `plan` (`lifecycle.ts:95-134`: `decide`
and `signOff` belong to other verbs). So it's right. `AGENTS.md` says status changes "only through
`transitionOrder()`": Task 8 must add the exception there, not only in `docs/agents/orders.md`.
Also say that the `undo` command calls `orderCommitted()` for an order it put back, as the old
branch did, or the invoices card goes stale.

### 13. Module form parts can be older than the version

Inferred: the order's lines are loaded by their own query in the slot, not in the statement that
reads the version. A cached lines query with a fresh `getOrder` gives old lines under a new
version. Narrow. One line in Task 1: "the edit page refreshes its parts' queries when it opens",
or accept it and say so.

### 14. Small corrections to the text

- "Every query then had to leave it out, in 139 files": the helpers did that in one place; the
  hand-written exceptions were 13 call sites in 11 files on `undo`. The argument stands without
  the number.
- "at most about a day" for files: the sweep takes files stored more than 24 hours ago
  (`server/files/stored.ts:105, :127-130`), so a photo added today and deleted today stays until
  the run after tomorrow's.
- `tenantDump()` takes tables with `organization_id`; contract coverage has none
  (`server/db/columns.ts:36-38`). Not in either closure, but say what the dump leaves out.
- Modules' sweeps get `heldKeys()` for free because they call core's `sweepFiles()` (verified:
  condition's `sweepConditionPhotos` through `jobs.fileSweeps`). Worth stating, since Task 6
  removes condition's `removingUnit` contribution and relies on it.

## What I checked and found sound

So it isn't re-examined: 30 pairs is right (six manual statuses, `lib/models.ts:142-149`, all
legal for `set`). The scheduling races are refused by the version rule (Start and `plan` log on
the order; a note is left out by its action). The undo of an order's delete may pass
`from: status` to the hooks: the checklists hook then skips its completion check
(`modules/checklists/server/checklists.ts`, `isDoneOrder(from)`), and materials works from the
ledger. A restored row's set-null columns come in pairs (`<name>Id`, `<name>OrganizationId`,
`columns.ts:153-166`), which "the columns it clears" covers. Nothing in `salvo-connect-demo`
breaks the plan: it adds a `transport` module with keys to customers and engineers only, one more
caller of `plan` (finding 7), and no new writer of an order's status outside `transitionOrder()`.

## Round 2

### 1. My findings

All resolved. The blocker (1) is "Holding" in Task 1, with the second click in Step 5 and Review
Focus 2. Of the important ones: the log's other readers (2) are in Task 2 with a guard spec; the
version counts parts for orders only (3); the unlinked movements, the stored module set and the
list of hooks are in (4); `tx.all` and `tx.run` are named, with the values spec first (5); the
closure spec is bounded and guarded (6); the gaps of (7) are each answered; the escrow table's
false row is now "still to build", and the ahead-of-use items are gone (8, 9).

A correction to my own review: I wrote that a unit covered by a contract can't be deleted. It can.
`contract_equipment` cascades on both keys (`modules/contracts/server/schema.ts:67-74`) and has no
`organization_id`, so it is in the unit's closure. The plan handles it ("Tables without `id` or
`organization_id` take part", and `tenantDump()` "through its parent").

### 2. What the revision introduced

Three things, all text changes, none structural.

**a. A batch that dies leaves its steps for ever.** `expiresAt` is "null while its batch runs", and
"an expired step is gone after another `runOperation()`, a running batch's isn't". A bulk command
that crashes or is cut off after some rows never reaches `offerOf()`, so those steps never expire
and are never deleted. With them stay their `undo_row`s, which `nextNumber()` counts and
`heldKeys()` protects: order numbers skipped and files kept indefinitely. _Change Global
Constraints:_ "Steps are deleted once that's a minute ago, **and steps without an expiry once they
are ten minutes old**, by the next `runOperation()` in the tenant and by the daily run." _Add to
Task 2, Step 1:_ "a batch that never finished: its steps are gone after ten minutes, and its kept
numbers and files with them."

**b. Task 1 tests something Task 2 builds.** Step 1 has "a change that was made and undone since
refuses too, naming who did it". There is no undo and no `undoneAt` until Task 2. _Move that case
to Task 2, Step 1_, worded "a form loaded before a change that was then undone is refused".

**c. One spec line in Task 6 doesn't say which delete.** "An unexpected second entry in the delete:
refused, and nothing is deleted" is true with `required` (the page's delete without a question). A
bulk delete isn't `required`: it deletes and offers nothing for that row. _Reword:_ "from the page:
refused, and nothing is deleted; in a bulk delete: deleted, and not counted in `records`."

Checked and consistent: the two-column version rule against `versionsOf()` and `isNewest()`;
`runIn()` against the escrow row that uses it; reading a step's rows before deleting it.

### 3. The rejections

None is a mistake that hurts a user or forces a rebuild.

- **The input schema (mine):** right to wait. Escrow adds it per operation it takes, and a stored
  input doesn't exist before escrow. No rebuild.
- **The logger's receipt (Astra 2):** reading the entries made since, with `max` coalesced to 0 and
  "about the operation's record" checked, covers what the receipt would. Both are in the plan.
- **The click's moment (Astra 17):** an optional argument later. No rebuild.
- **References without a foreign key (Astra 6):** I agree: same ids come back, and a delete leaves
  them as today.
- **A completion's follow-up order (Astra 16):** I agree with the reason. One thing to watch in
  Task 4's 30 pairs: if a module makes the follow-up inside the same transaction, it logs a second
  entry and the pair is not offered, which the report must then name, as the step already demands.
- **Reordered or split lines, and materials switched on under an open form (Astra 4):** flaws of
  the order form that exist on `develop`; the check on save doesn't make them worse.

Ready to build: yes, with the three text changes in section 2 (a matters; b and c are ordering and wording).
