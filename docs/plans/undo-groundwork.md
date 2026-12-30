# Undo, with the groundwork for escrow: implementation plan

> **Built.** The steps below record the implementation plan. For the next operation, see
> [the kit](../agents/kit.md#undo).

**Goal:** Undo for 30 seconds on order statuses, assigning, unit statuses, deletes and the schedule
board, plus a check on save, built so that every feature of the escrow plan can be added later
without rebuilding it.

**Architecture:** Each undoable change is a named **operation** with a JSON input, an `apply` and an
`undo`. `runOperation()` runs one in a transaction and stores an `undo_step`; `undoToken()` puts the
steps of a token back. A delete really deletes: the rows that go are copied to `deletion_row` first and put back on Undo, so no query anywhere has to know about deleted records. One number per record, its
newest log entry, tells whether it changed since; undo and the edit forms both use it.

**Tech Stack:** SvelteKit remote functions, Svelte 5, drizzle on SQLite (libsql and a Durable
Object), valibot, Paraglide, Vite+.

**Spec:** the scope agreed after the review ([fable.md](../reviews/undo/fable.md), round 4, widened
by Evert with deletes and the board) and [reversibility-escrow.md](reversibility-escrow.md) for what
must fit later. Reviewed by [Fable](../reviews/undo/plan-fable.md) and
[Astra](../reviews/undo/plan-astra.md); what became of their findings is at the end. The extras
and the storage for recovery up to a month come from [extras-fable.md](../reviews/undo/extras-fable.md)
and [extras-astra.md](../reviews/undo/extras-astra.md); the restore page itself is
[recently-deleted.md](recently-deleted.md). Code references
are to `develop` at `a2fad913`; `62e91c13` has `salvo-connect-demo` merged, so look line numbers up again.

## In short

| Step                      | What a user gets                                                                                                                 |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 1. Check on save          | An edit form can't silently overwrite someone else's change, and says which fields they changed                                  |
| 2, 3. Engine, unit status | Undo on bulk unit statuses; the toast, which says what can't be undone and why, and survives a reload; shortcut and history mark |
| 4. Orders                 | Undo on an order's status (cell and bulk) and on assigning                                                                       |
| 5, 6. Deletes             | Undo on deleting orders and units, with a link to what came back; single deletes lose their dialog                               |
| 7. Other deletes          | Undo on deleting customers, engineers, categories, contracts and materials                                                       |
| 8. Schedule board         | Undo on planning an order                                                                                                        |
| 9. Wiki and rules         | Documentation, and one rule for adding the next operation                                                                        |

Each step works and can be merged by itself.

## Global Constraints

- Branch `undoable-changes` from `develop` at `62e91c13` or later. Nothing is merged from `undo`; code
  is copied from it by path. Tag it `undo-prototype` before it's retired.
- Fresh migrations through `pnpm db:generate --name …`, in both streams. Never copy `undo`'s.
- `UNDO_SECONDS = 30`; the server accepts an undo until 35 seconds after the command finished its
  work, one moment for the whole token. Steps are deleted once that's a minute ago, and steps that never got an expiry (a bulk action that
  crashed) once they are ten minutes old, by the next `runOperation()` in the tenant and by the daily run.
- A deleted record is kept apart from the undo of it: `KEPT_FOR = { minutes: 10 }`, until
  [recently-deleted.md](recently-deleted.md) makes that 30 days. It's then deleted for good, once no
  step refers to it, by the same two.
- Only the user's own changes, in their tenant, through `forMembers`. No redo.
- An operation's name is stored, so it never changes. Its input and state are JSON.
- `apply` and `undo` do no I/O outside the database.
- Modules do nothing to be compatible with undo. A task that needs a module to register, filter or
  declare something for core's undo to be right has failed.
- Every text in `en` and `nl`. A statement binds at most 100 values. Every tenant query is scoped.
- Before each commit: the project's "Before committing" list. One full run at a time, in the lock.

## Decisions

### Deletes are real, and the rows are kept aside

The `undo` branch hid a deleted row behind `deletedAt`. The tenancy helpers left it out, but 13
queries needed it by hand, with a guard spec, and child tables still leaked (materials counted a
hidden order's lines). The purge that followed could remove a record someone had just restored.

Here the delete happens at once. In the same transaction, `captureRows()` first follows the foreign
keys in the drizzle schema and copies what is about to go: the row, everything that cascades from
it (modules' tables too, whether or not the module is on), and the references that `set null` would
clear. Undo inserts them with the same ids, which `AUTOINCREMENT` never gives out again.

|                       | Hidden with `deletedAt`                | Kept aside in `deletion_row`                            |
| --------------------- | -------------------------------------- | ------------------------------------------------------- |
| Reads                 | Every query must filter                | Nothing changes                                         |
| A new module's table  | Must be checked for leaks              | Followed through its foreign key                        |
| After the window      | A purge that must succeed, on an alarm | Old copies are deleted whenever it suits                |
| Another type, later   | `deletedAt`, a migration, its reads    | One operation                                           |
| Undo can fail because | The record changed                     | Its customer went, its stock or serial number was taken |

A kept record is a `deletion` of the tenant, which the user's undo step refers to. It doesn't belong to
the step: that goes with the user's account and after a minute, while a deletion can be kept for a
month and restored by someone else. Whoever restores it first uses it up.

Costs, accepted:

- The materials hook returns an order's stock and unlinks its stock movements from it. After an undo
  the order takes its stock again; the sums are right, but its earlier movements stay unlinked. If materials were switched off
  and on while it was planned, so that it held no stock, the undo takes it for the first time, as any
  status change would.
- A deleted record's photo and document files stay as long as its rows are kept, and then until a daily
  sweep that finds them older than a day: usually the next one, for a fresh upload the one after. Today they go at once. In return the
  module extension point `equipment.removing` goes away.
- What points at a record without a foreign key (the log, a draft defect's checklist) is left alone,
  as a delete leaves it today, and is right again after an undo because the ids are the same.

### Status, engineer and appointment are one decision

`orders.status`, `orders.assign` and `orders.plan` share one state and one way back:

```ts
type OrderDecision = {
	status: ManualOrderStatus;
	completedAt: string | null; // ISO
	engineerId: number | null;
	scheduledFor: string | null; // ISO
};
```

So an undo restores the completion date exactly, and the board's undo can restore "no date" and
"quote", which `plan` can't.

### One rule for "changed since"

A form and an undo ask the same question of the log, with one difference:

|                | A form's save                       | An undo                                                   |
| -------------- | ----------------------------------- | --------------------------------------------------------- |
| Compares       | The newest entry when it was loaded | The entry the change made                                 |
| Undone changes | Count, with the undo itself         | Don't: if B's change on top of A's was undone, A may undo |
| Must be        | Equal, so an invented id fails      | Equal                                                     |

- **For an order**, entries about it or a part of it (a line, a checklist, its classification) count.
  Only the order's form saves modules' parts, and only its hooks read them. Notes (`note_added`) and
  photos don't count.
- **For a customer, an engineer or a unit**, only entries about the record itself count. A scored
  component or a new site doesn't stop anyone, and no module has to say so.

A new kind of part of an order blocks until core exempts it: a refusal too many, never a silent
overwrite.

### What isn't offered

- A manual status change or a new appointment on an order reported in the customer portal
  mails the reporter at once. Changing only its engineer can be undone.
- A change that logged anything besides its own entry. That catches a hook that does more than
  expected, not a write nobody logs; the round-trip specs are for those.
- The edit forms, creating, invoicing, modules' own commands, both portals.

A bulk action still offers Undo for the rows that can, and names the others: "Undo covers 39 of 40.
ORD-12 can't be undone: the customer reported it and is told of changes."

## How escrow fits later

The first column is every feature of the escrow plan. The second is used by this plan's own steps;
nothing is built only for later.

| Later                               | Uses from this plan                                                                            | Still to build                                                                                                                                                                |
| ----------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A change that waits 30 seconds      | The operation: its name, its JSON input, `apply(tx, input)`                                    | An `escrow` table and `putInEscrow()`, which tries every waiting change and then this one, in a transaction it rolls back; the click's moment as an extra argument of `apply` |
| Making it real, as its author       | `runIn(tx, …)`, so applying, storing the step and deleting the waiting row are one transaction | `asMember()` beside `asSystem()`, which checks they may still; the timer and alarm, to copy from `undo-prototype`; an origin for `tellReporter()`, which reads the request    |
| One Undo button in two tiers        | `undoToken(token)`, the only entrance                                                          | Look in `escrow` first; if the row was just committed, go on to the steps                                                                                                     |
| Commit now                          | `UndoOffer`, which the toast reads                                                             | `waiting: true` on it, a button, a command that does what the timer does                                                                                                      |
| The door for a record that waits    | `type` and `input.id`: which record an operation is about, known before it runs                | The check, in `runIn()`, `beginOrderChange()`, the portals and jobs, with `recordActivity()` as backstop                                                                      |
| The author sees the waiting value   | Nothing                                                                                        | One expression per field, for the filter, sort, facets, page and buttons                                                                                                      |
| Edit locks                          | The pinned version and its check in the save's transaction, which a lock can't replace         | The lease table, renewing, taking over, the Edit button                                                                                                                       |
| The outbox                          | `undoable: "customer_told"`, and `tellReporter()` as the one place that mails                  | `hold()` with the rendered mail, cancelled per undone entry; then drop the exception for reported orders                                                                      |
| Modules' own undo                   | `operations()`, the one list; their deletes have it already (Task 7)                           | A collector for their other operations, that also finds a switched-off module's; what to refresh per type                                                                     |
| A record's entries go back together | One step and one transaction per change                                                        | Several entries on a step, and marking them all                                                                                                                               |
| Undo on an order's lines            | `state`, which can hold the quoted prices the log lacks                                        | An operation for the lines or the form                                                                                                                                        |
| The catalogue                       | `operations()`, and `UndoableDeletion` for the dialogs                                         | A browser-safe list of what each action does to undo, per surface, checked against the handlers                                                                               |

Two parts stay hard and no groundwork changes that: the author's view, and waiting changes that
depend on each other. The reviews found two traps to settle in that plan: two tries can both pass
before either is stored, and "commit the waiting change first" inside a transaction that is then
refused takes the waiting change with it.

## Review Focus

1. A planner deletes the newest order and a colleague creates one: the new order gets the next
   number, and Undo still works (Task 5).
2. A form keeps the version it was typed on, whatever refreshes: back and forward, a live update, a
   refused save followed by a second click (Task 1).
3. A bulk action that takes longer than 35 seconds, its last rows refused: Undo still covers its
   first rows (Task 2).
4. The engineer presses Start after being assigned by mistake: Undo is refused, naming them (Task 4).
5. The daily file sweep runs within the window of a delete: the photos survive (Task 5).

## Files

| File                                                        | Holds                                                                                 |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `src/lib/server/activity/version.ts`                        | `versionsOf()`, `refuseIfChanged()`, `isNewest()`                                     |
| `src/lib/server/undo/operation.ts`                          | `Operation`, `Applied`, `defineOperation()`                                           |
| `src/lib/server/undo/run.ts`                                | `runOperation()`, `runIn()`, `newBatch()`, `offerOf()`, `deleteOldSteps()`            |
| `src/lib/server/undo/undo.ts`                               | `undoToken()`                                                                         |
| `src/lib/server/undo/rows.ts`                               | `captureRows()`, `restoreRows()`, `heldKeys()`, `deleteOldDeletions()`                |
| `src/lib/server/undo/operations.ts`                         | `operations()`, the core's list; imported only by the undo command and the guard spec |
| `src/lib/server/db/schema/undo.ts`                          | The tables `undo_step`, `deletion` and `deletion_row`                                 |
| `src/lib/activity/undo.ts`                                  | The window's constants and `UndoOffer`                                                |
| `src/lib/components/undo/*`                                 | Copied from `undo`: toast, ring button, shortcut                                      |
| `src/routes/office/undo.remote.ts`                          | The `undo` command and what it refreshes; `getOpenOffers()`                           |
| `src/lib/server/records.ts`                                 | `defineRemoval()`, which makes each removal an operation; `recordDelete`              |
| `src/lib/orders/server/operations.ts`                       | `orderStatus`, `orderAssign`, `orderPlan`, `orderDelete`                              |
| `src/lib/equipment/server/operations.ts`                    | `unitStatus`                                                                          |
| `src/tests/unit/lib/server/undo/round-trip.test-support.ts` | `tenantDump()`                                                                        |

## What to copy from `undo`

The interface and its tests largely carry over; the server's engine doesn't, since it worked out an undo
from the log and hid deleted rows. New files: `git checkout undo -- <path>`. Changed files:
`git diff afea8f99 undo -- <path> | git apply -3`, which needs merging by hand only in
`notifications.ts`: `develop` hasn't touched the others since. Read what you copy: it's reviewed like new code, and nothing unused stays.

| Task    | Copy, then adapt                                                                                                                                                    | To adapt                                                          |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| 2       | `src/lib/activity/undo.ts`, `src/routes/office/undo.remote.ts`, the filter in `notifications.ts`, the `common_undo_*` messages in both languages                    | An offer instead of a token; refreshes for the other types        |
| 2, 4, 6 | From `undo.spec.ts`: window, own user only, changed since, bulk with skips, stock running short, tenant isolation                                                   | Other calls, the same expectations                                |
| 3       | `src/lib/components/undo/*`, `activity-list.svelte`, `feed.ts`, `bulk-actions.ts`, `bulk-action-bar.svelte`, the shell's `+layout.svelte`, `equipment.undo.test.ts` | What can't be undone, open offers after a reload, closing a toast |
| 4       | `status-cell.svelte`, `undoUpdates` in both `list/bulk-actions.ts`, `orders.undo.test.ts`                                                                           | Little                                                            |
| 6       | `delete-dialog.svelte`, `doneAt()` in `src/lib/server/forms.ts`                                                                                                     | `UndoableDeletion`, the link to what came back                    |
| 9       | The wiki page, its twin, the playground and the timeline, with their specs                                                                                          | The text about deletes                                            |

Don't copy: `src/lib/server/activity/{undo,offer,core-undo}.ts` and the changes to `log.ts` (the wording
of `changedSince()` can be reused in Task 1), `deletedAt` with everything that filters on it
(`auth/hidden.ts`, `session.ts`, `records.ts`, `numbering.ts`, `qr.ts`), the purge (`jobs/later*.ts`,
`_ops/later`, `cloudflare/entry.ts`), Undo on the edit forms, the migrations, and tests that expect a
hidden row.

---

### Task 1: The check on save

**Files:**

- Create: `src/lib/server/activity/version.ts`, `src/tests/unit/lib/server/activity/version.spec.ts`
- Modify: `src/lib/components/form/record-form.svelte` and `record-form.ts` (the pinned `version`),
  `src/lib/orders/order.remote.ts`, `src/lib/customers/customers.remote.ts`,
  `src/lib/engineers/engineers.remote.ts`, `src/lib/equipment/equipment.remote.ts` (query, schema and
  save of each edit form), the four edit pages in `src/routes/(app)/`, and
  `src/modules/materials/server/lines.ts` (`recordOrderLines()`)
- Test: `src/tests/e2e/orders.live.test.ts`

**Interfaces, produces:**

```ts
type Versioned = "order" | "customer" | "engineer" | "equipment";
/** The newest entry of each record that counts for its form, 0 without one. Undone ones count. */
versionsOf(runner: Runner, type: Versioned, ids: readonly number[]): Promise<Map<number, number>>
/** Refuses, naming who made the newest change and what changed since, unless `version` is the record's. */
refuseIfChanged(tx: Transaction, record: { type: Versioned; id: number }, version: number): Promise<void>
```

- **Reading:** a record's query finds the ids, reads their versions, and only then reads the records by
  those ids. Data newer than its version costs a needless refusal at worst; the other way round would
  overwrite silently. The order's module parts have queries of their own: the edit page refreshes and
  awaits them after the version, before their editors fill, also on Reload.
- **Holding:** the form takes the record's id and version once, when its fields are filled, and keeps it until it
  starts afresh (`{#key loaded}`) or saves. It isn't bound to the query, which can refresh under the
  typed text. The snapshot keeps both with what was typed, also when only a
  module's part was changed.
- **Saving:** all four saves read the record in the transaction, call `refuseIfChanged()`, then
  check, write and log from that same row. `version` is taken off the input first, so it never
  reaches the row, the hooks or the log.
- **The order form's parts:** it also posts which modules' parts it showed. If those aren't the ones
  enabled at the save, it's refused with Reload. Otherwise a form opened before materials was
  switched on would empty the order's lines, since a missing part reads as no lines.
- **Lines:** splitting a line or changing their order isn't logged now, though a split can change the
  amount (each line is rounded). `recordOrderLines()` logs that too, as one `order_line` entry. That
  isn't something materials does for undo: every mutation is logged.

What changed comes from the entries newer than `version` that count: the labels of their fields
(`fieldLabel()` in `src/lib/activity/format.ts`), or for an entry about a part its type's noun, each
once, at most three and then "and {count} more". No values: the history has them.

Messages: `common_save_changed_by` "Changed by {name} since you opened this: {fields}. Load the latest
version first." / "Gewijzigd door {name} sinds je dit opende: {fields}. Laad eerst de nieuwste versie."; and one for a
change of your own in another tab: "You changed this in another tab…" / "Je hebt dit in een ander
tabblad gewijzigd…".

- [ ] **Step 1: Failing spec** `version.spec.ts`, with the harness, on an order of North:
  - a status change by another planner refuses `updateOrder`, status 400, with their name and
    "status", and the
    order's row and lines are as the other planner left them;
  - so does a changed line (`order_line`, parent the order);
  - `addNote` and an added photo don't;
  - your own change with the old version refuses too;
  - `version: 999999999` refuses;
  - the same for `updateCustomer`, `updateEngineer` and `updateEquipment`;
  - an engineer's `logHours` refuses `updateOrder`;
  - one metre at 101 cents split into two halves by a colleague (102 cents) refuses, and so does a
    changed order of the lines;
  - materials switched on or off while the form was open refuses, and the lines and stock stay;
    lines someone removed on purpose are removed;
  - a unit whose serial number now belongs to another unit: refused, and that one is untouched;
  - a unit's new component, defect or document, and a customer's new site, don't;
  - the version and the order's units and lines come from before a commit made while the query runs,
    or the save is refused.
- [ ] **Step 2:** `pnpm exec vp test run src/tests/unit/lib/server/activity/version.spec.ts`: FAIL,
      `versionsOf` isn't defined.
- [ ] **Step 3: Implement.** This also mends `updateEquipment`, `updateCustomer` and
      `updateEngineer`, which read the log's `before` outside the transaction now.
- [ ] **Step 4:** The spec passes. Existing form specs post the version they loaded.
- [ ] **Step 5: E2e.** Two planners open the same order's form; the first saves; the second's save
      shows the message and keeps what was typed; Save again is refused again; Reload in the notice
      loads the latest. Your own change in another tab shows a Reload with the refusal. Then: type
      in the form, leave, let the other planner save, go back: the typed text is there and the save is refused; the same
      with only a line changed.
- [ ] **Step 6:** Update the wiki page of the activity log and its Dutch twin. Commit:
      `feat: an edit form refuses to overwrite someone else's change`.

### Task 2: The engine, with unit statuses

**Files:**

- Create: `src/lib/server/undo/{operation,run,undo,operations}.ts`,
  `src/lib/server/db/schema/undo.ts`, `src/lib/equipment/server/operations.ts`,
  `src/lib/activity/undo.ts`, `src/routes/office/undo.remote.ts`,
  `src/tests/unit/lib/server/undo/{undo.spec,round-trip.test-support}.ts`
- Modify: `src/lib/server/db/schema.ts`, `schema/infra.ts` (`activity.undoneAt: moment("undone_at")`),
  `src/lib/models.ts` (action `undone`), `src/lib/activity/subjects.ts` (its sentence),
  `src/lib/server/activity/version.ts` (`isNewest()`),
  `src/lib/components/data-table/bulk-actions.ts` (`BulkResult.undo?: UndoOffer` and
  `BulkResult.final?: { label: string; reason: Final }[]`),
  `src/lib/server/notifications/notifications.ts`,
  `src/lib/equipment/list/equipment-list.remote.ts:145`, `src/lib/server/jobs/daily.ts`

**Interfaces, produces:**

```ts
type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

type OperationInput = { id: number } & { [key: string]: Json };

interface Operation<Input extends OperationInput = OperationInput, State extends Json = Json> {
	readonly name: string;
	/** The type of the record `input.id` is about; none for a removal, whose subject has it. */
	readonly type?: Versioned;
	/** Makes the change and logs its one entry; `undefined` when there was nothing to change. */
	apply(tx: Transaction, input: Input): Promise<Applied<State> | undefined>;
	/** Puts it back. Doesn't log: `undoToken()` does. */
	undo(tx: Transaction, step: { subject: Subject; state: State; rows: CapturedRow[] }): Promise<void>;
}
/** Why a change can't be undone: its message is `common_undo_final_<reason>`. */
type Final = "customer_told" | "more_changed";

interface Applied<State> {
	subject: Subject;
	state: State;
	/** True, or why it can't be taken back. */
	undoable: true | Final;
	/** The rows a delete took along (Task 5). */
	rows?: CapturedRow[];
}

/** A kept row (Task 5 fills these). */
interface CapturedRow { table: string; cleared: boolean; values: Record<string, Json> }

/** Milliseconds from the request start. The browser counts from its own sentAt. */
interface UndoOffer { token: string; records: number; runsFor: number }
/** Whether anything changed, which a bulk action counts, apart from whether it can be undone. */
interface Ran { changed: boolean; undo?: UndoOffer; final?: Final }
interface Batch { readonly token: string; readonly startedAt: Temporal.Instant }
interface RunOptions {
	batch?: Batch;
	/** Throws, so nothing is changed, when the change couldn't be undone. */
	required?: boolean;
}

/** One change in a transaction of its own. Without a batch it answers its offer. */
runOperation<I extends OperationInput, S extends Json>(operation: Operation<I, S>, input: I, options?: RunOptions): Promise<Ran>
runIn<I extends OperationInput, S extends Json>(tx: Transaction, operation: Operation<I, S>, input: I, options?: RunOptions): Promise<Ran>
newBatch(): Batch
/** Sets when the batch's steps expire, and counts them; none: no offer. */
offerOf(batch: Batch): Promise<UndoOffer | undefined>
/** Whether `entryId` is the record's newest entry, leaving out undone and `undone` ones. */
isNewest(tx: Transaction, record: { type: string; id: number }, entryId: number): Promise<boolean>
undoToken(token: string, operations: readonly Pick<Operation, "name" | "undo">[]): Promise<UndoResult> // BulkResult & { undone: Subject[] }
```

```ts
undo_step: token, operation, userId → user (cascade), subjectType, subjectId, subjectLabel,
           entryId, state (json), modules (json), deletionId → deletion (cascade, null but for a delete),
           expiresAt (null while its batch runs), createdAt; index (organization_id, token), (user_id)
deletion:  subjectType, subjectId, subjectLabel, entryId, keptUntil, createdAt; index (organization_id, keptUntil)
deletion_row: deletionId → deletion (cascade), position, tableName, cleared (boolean), values (json);
           index (organization_id, tableName)
```

`runIn()` notes `max(activity.id)` (0 for an empty log), runs `apply`, and reads the entries made
since. SQLite has one writer, so they are all this transaction's. If there is exactly one, about the
record with `input.id`, and `undoable` is true, it stores the step; if there are others, the reason is
`more_changed`. Rows that `apply` answers are stored as a `deletion` either way, so a delete without
Undo is kept too. `required` and no step: throw. A foreign-key
error inside a delete's `apply` becomes a `Refused` there, as `refuseIfReferenced()` does today, and
a 404 still counts as missing in a bulk result. Without a batch the step gets its expiry in this
transaction. A bulk action counts `changed`, once the row's transaction has committed, and decides
"unchanged" inside it, not from the list it was given.

`undoToken()` loads the user's steps of the token, newest first, and refuses when there are none, their batch hasn't finished, or they have expired (all `m.common_undo_unavailable()`). Per step, in a transaction of its own, in
this order:

1. Read the step again with its deletion's rows, then delete it, and the deletion, with `returning`. None deleted: it was undone
   meanwhile, and that record is skipped. Two undos of one token may share its records between them;
   each goes back once.
2. Refuse unless `isNewest()`, and unless the tenant's modules are those stored with the step:
   another set of hooks would run on the way back, and leave stock taken or untaken.
3. Run the operation's `undo`, set `undoneAt` on the entry, and log an `undone` entry with the entry's
   changes the other way round.

A refusal rolls all of it back, the step included, and skips that record with its reason; if nothing
could be undone, refuse with the first reason. The `undo` command then refreshes per record type what
shows it, and calls `orderCommitted()` for an order, so the modules' cards follow.

The log has other readers than the history and the bell. Go through every `from(activity)` in `src`
(eight files at `a2fad913`: also `activity.remote.ts`, `equipment/server/timeline.ts`, condition's
`history.ts`, docks' `board.remote.ts`, the customer portal's `client.remote.ts` and
`timeline.ts`), decide whether an undone change may show there, and filter where not. A guard spec
lists the readers with the decision.

`getOpenOffers()` (`forMembers.query`) answers the user's own offers in this tenant that still run,
newest first, each with `token`, `records`, `runsFor` and, for one record, `label`. No contents.

`unitStatus` is named `equipment.status`, with input `{ id, to }` and state `{ status }`. It reads
the unit inside the transaction, not from the bulk's list.

- [ ] **Step 1: Failing spec** `undo.spec.ts`:
  - `bulkSetEquipmentStatus` on three units answers `undo: { token, records: 3 }`; `undo` puts back
    each unit's own status; `tenantDump()` before and after are equal;
  - the entry has `undoneAt`, an `undone` entry follows, and a colleague's bell shows neither;
  - a unit that already had the status isn't counted; none changed: no `undo`;
  - one unit changed since by another planner: that one is skipped naming them, the others go back;
  - A changes, B changes, B undoes, A undoes: allowed;
  - the token of another user, of another tenant, and used twice: 400;
  - 36 seconds after the command finished: 400. A batch whose first row changed 60 seconds before it
    finished, and whose last ten rows were refused: all are undone within the window;
  - an expired step is gone after another `runOperation()`, a running batch's isn't;
  - a batch that never finished: its token is refused, and after ten minutes its steps are gone, with
    the numbers and files they held;
  - two undos of one token of three units at the same time: each unit goes back once;
  - a form loaded before a change that was then undone is refused, naming who undid it;
  - a unit changed but not undoable counts in `done` and not in `records`;
  - an `undo` that throws halfway leaves the record, the step and its rows as they were;
  - a module switched on or off in between: refused;
  - an operation that logs two entries, or whose one entry is about another record, answers no offer and
    `final: "more_changed"`; one whose `apply` gives a reason answers that; with `required` both change
    nothing;
  - `getOpenOffers()` has a running offer, and not one that expired, was used, belongs to another user
    or tenant, or whose batch still runs.
- [ ] **Step 2: `tenantDump(organizationId, { except })`:** every table of the schema, the modules'
      included, as raw rows ordered by primary key; a table without `organization_id`
      (`contract_equipment`) through its parent. Always without
      `activity`, `undo_step`, `deletion` and `deletion_row`.
- [ ] **Step 3:** Run it: FAIL. Generate the migration `add-undo`; implement.
- [ ] **Step 4: Guard spec:** the names in `operations()` are unique, and every
      `defineOperation(` in `src` outside the tests is in that list.
- [ ] **Step 5:** The specs pass, `migrations.spec.ts` and `durable.spec.ts` too. Commit:
      `feat: operations that can be undone, with the units' status as the first`.

### Task 3: The toast, the shortcut and the history

**Files:**

- Copy from `undo`, then adapt to `UndoOffer`: `src/lib/components/undo/*`, its specs, and the
  layout's `provideUndo()` and shortcut in `src/routes/(app)/+layout.svelte`
- Modify: the bulk action bar and row menu, which toast the result and list what's `final` beside what
  was skipped, the history card and `feed.ts` (`undone` on an entry)
- Test: `src/tests/e2e/equipment.undo.test.ts`

**Interfaces, produces:** `toastChange(message: string, undo: UndoOffer | undefined, options: { sentAt: number; final?: BulkResult["final"]; updates?: () => RemoteQueryUpdate[] })`.

The shell asks `getOpenOffers()` once when it loads, and shows a toast for each with the time that's
left. Closing a toast only hides it: the shortcut works until the offer ends, and a reload shows it
again.

- [ ] **Step 1: Failing component spec:** the toast shows Undo for 30 seconds by the clock, also with
      the pointer on it; Ctrl/Cmd+Z undoes the newest offer that still runs, also when its toast was
      closed, and does nothing while a text field
      has the focus; two clicks send one command; with `records` below `done` the toast adds
      `common_undo_covers` "Undo covers {records} of {done}" / "Ongedaan maken geldt voor {records}
      van {done}"; the first `final` record is named with its reason, and "and {count} more" opens the
      list. `common_undo_final_customer_told` "{label} can't be undone: the customer reported it and is
      told of changes" / "{label} kan niet ongedaan worden gemaakt: de klant heeft het gemeld en krijgt
      bericht van wijzigingen"; `common_undo_final_more_changed` "{label} can't be undone: more changed
      with it" / "{label} kan niet ongedaan worden gemaakt: er is meer mee veranderd". After a reload:
      `common_undo_recent` "You just changed {label}" / "Je hebt net {label} gewijzigd".
- [ ] **Step 2:** Implement; the spec passes. Run `svelte-autofixer` on each component.
- [ ] **Step 3: E2e:** set two units to another status in bulk, press Undo, see both back in the list
      and "Undone" in the history. As another planner, see the list follow without a reload.
      Change one, reload the page, and Undo is still there with less time left.
- [ ] **Step 4:** Commit: `feat: Undo on the toast of a bulk status change`.

### Task 4: An order's status and engineer

**Files:**

- Create: `src/lib/orders/server/operations.ts`, `src/tests/unit/lib/orders/server/undo.spec.ts`
- Modify: `src/lib/orders/server/lifecycle.ts` (add `restoreDecision()`, sharing
  the write and the hooks with `transitionOrder()`), `order-changes.ts` (`assignOrder(tx, id, engineerId)`, which checks the
  engineer itself), `src/lib/orders/list/order-bulk.remote.ts`, `order-status.remote.ts` and the
  status cell, `src/lib/server/undo/operations.ts`
- Test: `src/tests/e2e/orders.undo.test.ts`

**Interfaces, produces:**

```ts
/** Puts an order's status, completion date, engineer and appointment back. Logs and mails nothing. */
restoreDecision(tx: Transaction, id: number, to: OrderDecision): Promise<void>
decisionOf(order: typeof order.$inferSelect): OrderDecision
```

`restoreDecision()` refuses an order that can't be `set` now, and an engineer who was given back but
is inactive or gone (`assigneeProblem(engineerId, tx)`, only when the engineer changes). It calls `saveOrderParts()` when the status
differs. Names: `orders.status` (input `{ id, to }`) and `orders.assign` (`{ id, engineerId }`).
`orders.status` answers
`undoable: "customer_told"` for an order with an `order_request` row.

- [ ] **Step 1: Failing spec.** For each of the 30 pairs of different `manualOrderStatuses`, on an
      order with an engineer, a date, two material lines and a completed checklist, in a tenant with
      every module on: change, undo, compare `tenantDump(…, { except: ["stock_movement"] })`, and
      compare the ledger's sum per order and material. A pair whose forward change is refused
      asserts that refusal instead: list the expected refusals before running. A pair that can't pass
      gets a `Final` reason and is named in the task's report, with why; it's never dropped
      silently.
- [ ] **Step 2: Failing spec, the rest:**
  - assign, then the engineer presses Start: refused, naming the engineer;
  - a status change, then a colleague plans the same order: refused;
  - a status change, then the engineer adds a note: undone;
  - materials used up in between, so the way back has too little stock: refused with the module's
    message, and the order stays as it was;
  - materials switched off and on before the change, so the order holds no stock: the sums after the
    undo are what its status asks;
  - the previous engineer made inactive in between: refused;
  - a bulk status on 3 orders of which one was reported: `records: 2`, the third in `final`
    with its number and reason, and Undo leaves it;
  - undoing completed → in progress gives back the original `completedAt`.
- [ ] **Step 3: Guard spec:** the contributors to `orders.saving` and `orders.units` are the ones the
      round trip covers (materials, checklists, partner-programme). A new one fails until its rows
      are in the fixture. It's core's list; the module does nothing.
- [ ] **Step 4:** Run: FAIL. Implement; the specs pass.
- [ ] **Step 5: E2e:** change a status in the cell, press Undo, see it back; assign two orders in
      bulk, press Undo, and the engineer's portal follows.
- [ ] **Step 6:** Commit: `feat: Undo on an order's status and on assigning`.

### Task 5: Keeping deleted rows aside

**Files:**

- Create: `src/lib/server/undo/rows.ts`, `src/tests/unit/lib/server/undo/rows.spec.ts`
- Modify: `src/lib/server/undo/{run,undo}.ts` (store `rows` as a deletion; hand them to `undo`),
  `src/lib/server/jobs/daily.ts`,
  `src/lib/server/db/errors.ts` (`isUniqueViolation()`), `src/lib/server/numbering.ts`,
  `src/lib/server/files/stored.ts` and the three `referenced` callbacks it's given (they take the
  transaction)

**Interfaces, produces:**

```ts
/** What deleting the tenant's row `id` of `table` takes along or clears, parents before children. */
captureRows(tx: Transaction, table: SQLiteTable & TenantTable, id: number): Promise<CapturedRow[]>
restoreRows(tx: Transaction, rows: readonly CapturedRow[]): Promise<void>
/** Of `keys`, those a kept row mentions. */
heldKeys(tx: Transaction, keys: readonly string[]): Promise<string[]>
/** Deletes for good what the tenant kept past its `keptUntil` and no step refers to. */
deleteOldDeletions(tx: Transaction, now: Temporal.Instant): Promise<number>
```

The schema decides which rows: `getTableConfig(table).foreignKeys` over the core's and all modules'
tables gives, per table, who refers to it, by which columns, and with what `onDelete`. Work the graph
out once per process.

- Follow `cascade` recursively, by all columns of a key (a checklist hangs on an order's unit by two),
  a row once per table and primary key. Tables without `id` or `organization_id` take part.
- For `set null`, keep the row's key and the columns it clears, per key. `restoreRows()` sets them
  again only while that key is still wholly null and the row is there, and leaves it otherwise.
- Insert in foreign-key order. Never replace a row.
- A kept row's own keys say which columns its table had. A column the table no longer has, or a new one
  that is required and has no default: refuse, naming the table. A new column that may be null or has a
  default gets that.
- Read with `tx.all(sql…)` and write with `tx.run(sql…)`, with table and column names from the schema.
  Never `tx.insert(table)`: it would convert moments and days a second time.

A foreign-key or uniqueness error on the way back becomes a `Refused`: `common_undo_no_room`
"{label} can't be put back: something it belongs to is gone, or its number is taken" / "{label} kan
niet terug: iets waar het bij hoort is weg, of het nummer is al in gebruik".

`nextNumber()` also counts the numbers in kept rows of its table, found by `deletion_row`'s index. One lookup in `stored.ts` answers which of some keys are still
needed, by `referenced` or `heldKeys()`, read in one transaction. `sweepFiles()` uses it, and so does
the clean-up of a removed component's photos (`photoFilesOf()` in condition's `photos.ts`), which can
share a file with a deleted unit. Deleting files stays outside the transaction, and `discardFiles()`
itself doesn't change: failed uploads use it too.

- [ ] **Step 1: Failing spec, the values first:** a row with a moment, a day, a boolean, a real, JSON
      text, a signature, an empty string and a null survives capture and restore, on libsql and in
      workerd (`durable.spec.ts` uses a mock, so check it once through `pnpm dev:cloudflare` before
      building on it). Don't go on until both pass.
- [ ] **Step 2: Failing spec, the rows:**
  - for **every** table reached from `order` and from `equipment` (12 keys lead straight to the one,
    11 to the other): a fixture row, delete, restore, and `tenantDump()` is equal. A guard spec works
    out both sets from the schema and fails for a table without a fixture;
  - a cleared reference (a dock's door) comes back, but not when it was set to another unit since;
  - the parent deleted meanwhile, and the serial number taken meanwhile: `Refused`, nothing written;
  - `createOrder` between a delete of the newest order and its undo gets the next number;
  - a sweep within the window keeps the files, also one that another record's cleanup discards; after
    the deletion is gone it deletes them;
  - the user's account goes: their step too, the deletion stays until its time;
  - a deletion a step still refers to isn't deleted, one past its time is, with its rows;
  - a kept row without a column that was added with a default comes back; with a column the table
    doesn't have it's refused, and stays kept.
- [ ] **Step 3:** Run: FAIL. Implement; the specs pass.
- [ ] **Step 4:** Commit: `feat: a delete keeps its rows aside to put back`.

### Task 6: Undo on deleting orders and units

**Files:**

- Modify: `src/lib/server/records.ts` (`defineRemoval()`), `src/lib/server/undo/operations.ts`,
  `src/lib/orders/server/{operations,order-changes}.ts`, `src/lib/orders/order.remote.ts`,
  `src/lib/equipment/server/equipment.ts`, `src/lib/equipment/equipment.remote.ts`,
  both bulk deletes, the two record pages
  (`src/routes/(app)/orders/[number]/+page.svelte`, `equipment/[serial]/+page.svelte`),
  `src/lib/components/record-page.svelte` and its `DeleteDialog`,
  `src/lib/server/activity/feed.ts` (`subjectStates()`)
- Delete: `removingUnit` in `src/lib/equipment/extensions.ts` with condition's contribution, and the
  parts of `photos.ts` and `documents.ts` only a delete used. Their specs (`photo-cleanup.spec.ts` of
  orders and of condition, `documents.spec.ts`) now expect the sweep to do it
- Test: `src/tests/unit/lib/orders/server/undo.spec.ts`, `src/tests/unit/lib/equipment/server/undo.spec.ts`,
  `src/tests/e2e/{orders,equipment}.undo.test.ts`

**Interfaces:** consumes `captureRows()` and `restoreRows()`. Produces `orders.delete` and
`record.delete`, input `{ id }`, state `{}`; and:

```ts
/** Puts back what any removal kept. Registered once; each removal brings its own `apply`. */
const recordDelete: Pick<Operation, "name" | "undo">;
/** What `defineRemoval()` answers. Without `required` or a batch it runs as today, with an offer. */
type Remove = (id: number, options?: RunOptions) => Promise<Ran>;
```

`defineRemoval()` runs its rule as an operation named `record.delete`: find, blockers, capture,
`before`, delete, log. Capture comes before `before`, which only clears what the delete would take
along (a contract's coverage). `undoToken()` needs an operation's name and `undo` only, so a module's
removal is undone without being registered. `afterwards` goes, since units were its only user.

```ts
/** A delete form's answer; the dialog goes to `location` itself, since a redirect carries no token. */
interface UndoableDeletion {
	location: string;
	undo: UndoOffer;
}
```

`DeleteDialog` leaves out its question only with `undoable`, whose type demands a form that answers
`UndoableDeletion`. The form runs its operation with `required`, so a delete without a question
either can be undone or doesn't happen. So a page can't drop the dialog of a delete that is for good.

When an undo brought back one deleted record, the `undo` command also answers a link to it, by its id
and current label as the history links it (`present()` in `feed.ts`), if the user may open it. The
toast shows "Open {label}" / "{label} openen" (`common_undo_open`). Nobody is taken there by itself.

`orders.delete` keeps today's order: the editable check, `saveOrderParts({ status: null })`, capture,
delete, log. Capture comes after the hook, so the undo starts from what the hook left; undo restores
the rows and calls `saveOrderParts({ from: status, status })`, which takes the stock again.

A deletion with `undoneAt` no longer counts as gone in `subjectStates()`.

- [ ] **Step 1: Failing specs:**
  - an order with units, lines, notes, photos, a sign-off, a portal request, a draft checklist and a
    classification: delete, undo, `tenantDump()` equal but for `stock_movement`, whose sums are equal;
  - the same for a unit with documents, components, defects, a maintenance plan and a dock's door;
  - with materials switched off all along, a quote's lines come back too;
  - an unexpected second entry in the delete: from the page, refused and nothing deleted; in bulk,
    deleted and not counted in `records`;
  - within the window another planner's list, page and portal have no trace of it, and a request by
    its id is a 404;
  - the stock used in between: refused with the module's message, and the order stays deleted;
  - today's refusals (invoiced, a unit with orders, a filled-in checklist) are unchanged, offer
    nothing and keep no rows;
  - after an undo the history links to the record again, and the answer has its link; an undo of two
    records has none;
  - a bulk delete's row without Undo is kept as a deletion.
- [ ] **Step 2:** Run: FAIL. Implement with the dialogs still there; the specs pass. Commit:
      `feat: Undo on deleting an order or a unit`.
- [ ] **Step 3: Measure** a bulk delete of 500 seeded orders and its undo, against `develop`: time and
      number of statements. One read per key already makes 6,000. More than twice as slow, or over 5
      seconds: combine the reads per level before going on.
- [ ] **Step 4: E2e:** delete from the page: no question, the list opens, Undo brings it back with
      its lines and photo, and "Open" goes to it. A bulk delete still asks, and offers Undo. A customer's delete still asks.
- [ ] **Step 5:** Drop the single deletes' dialogs; e2e passes. Commit:
      `feat: deleting an order or a unit asks nothing, since it can be undone`.

### Task 7: Undo on the other removals

**Files:**

- Modify: the delete commands and bulk deletes that call `removeCustomer`, `removeEngineer`,
  `removeCategory`, `removeContract`, `removeMaterial` and the shop's `deleteCategory`
  (`customers.remote.ts`, `engineers.remote.ts`, `categories.remote.ts`, `contracts.remote.ts`,
  `material.remote.ts`, `material-list.remote.ts`, parts-shop's `categories.remote.ts`), and where
  their result is toasted
- Test: `src/tests/unit/lib/server/undo/removals.spec.ts`, `src/tests/e2e/customers.undo.test.ts`

**Interfaces:** consumes `Remove`. The commands answer its offer; a bulk delete passes its batch. The
module list follows Undo through `refreshOnActivity`. Keep module queries out of the toast's
`updates` because SvelteKit fails queries the core `undo` command doesn't answer.

These deletes keep their question: they're rare, and a customer takes its sites and portal access
along. Parts with a removal of their own (sites, documents, components, zones) stay as they are.

- [ ] **Step 1: Failing spec:** for each of the six, a record with everything that cascades from it or
      is cleared by it: delete, undo, `tenantDump()` equal. For a customer that includes sites, notes on
      access and portal contacts, for a contract its coverage. The closure guard of Task 5 now covers
      every table given to `defineRemoval()`. A blocked delete is refused as today and keeps nothing.
      A removal that can't pass gets a `Final` reason and is named in the task's report.
- [ ] **Step 2:** Run: FAIL. Implement; the specs pass.
- [ ] **Step 3: E2e:** delete a customer with a site, press Undo, and open it from the toast.
- [ ] **Step 4:** Commit: `feat: Undo on deleting customers, engineers, contracts, materials and categories`.

### Task 8: Undo on the schedule board

**Files:**

- Modify: `src/lib/orders/server/operations.ts` (`orderPlan`),
  `src/modules/schedule/schedule.remote.ts`, `src/modules/schedule/board/board-drag.svelte.ts`,
  `src/modules/schedule/form/schedule-dialog.svelte`
- Test: `src/modules/schedule/tests/unit/server/undo.spec.ts`,
  `src/modules/schedule/tests/e2e/schedule.undo.test.ts`

**Interfaces:** consumes `restoreDecision()`. Produces `orders.plan`, input
`{ id, engineerId, day, time }` with the day as text, which `apply` turns into the `Temporal.PlainDate` that
`transitionOrder()`'s `plan` takes; a move to where the order already is changes and logs nothing;
a reported order gets `undoable: "customer_told"` only if its status or exact appointment changes.
A move to another engineer alone can be undone. The move requests `getSchedule`. The board
follows Undo through `watchSchedule`, so the toast omits `updates`. Planning while accepting
a report and the assistant's proposals still call `plan` without Undo.

- [ ] **Step 1: Failing spec:** planning a quote without engineer or date and undoing gives back a
      quote with neither, and its stock; a move to another engineer and time comes back; a move
      after which the engineer set out is refused; dropping it where it was answers no offer; a
      reported order gets a new appointment, offers nothing and says why. Changing only its
      engineer still offers Undo.
- [ ] **Step 2:** Run: FAIL. Implement; it passes.
- [ ] **Step 3: E2e:** drag an order to another engineer, press Ctrl/Cmd+Z, and it's back in place; the same
      from the dialog.
- [ ] **Step 4:** Commit: `feat: Undo on the schedule board`.

### Task 9: Documentation

**Files:**

- Create: `src/wiki/pages/across/undo.md` and `undo.nl.md`, from the `undo` branch, rewritten; its
  playground and timeline
- Modify: `AGENTS.md` (an order's status also changes through `restoreDecision()`), `docs/agents/kit.md`, `docs/agents/database.md`, `docs/agents/orders.md`,
  `docs/plans/README.md`, the wiki pages of orders, equipment and the schedule with their twins

- [ ] **Step 1:** In `kit.md`, the rule for the next operation: one definition, whose `apply` is the
      path every other caller uses; JSON input and state; a `tenantDump()` round trip; nothing sent
      outside, or a `Final` reason; and its line in `operations()`. A removal made with
      `defineRemoval()` has undo by itself. In `database.md`: a migration that renames a column or
      changes what it means converts the kept rows in `deletion_row` too.
- [ ] **Step 2:** The wiki: what can be undone, what can't and why, when it's refused, and that a
      deleted record's files go with the daily sweep.
- [ ] **Step 3:** `pnpm run check`, `pnpm knip`, then `pnpm test` in the lock. Check the undo of a
      delete in workerd (`pnpm dev:cloudflare`), and stop that server. Commit:
      `docs: undo, and how to add an operation`.

## Not in this plan

Escrow, edit locks, the outbox and modules' operations (see the table above); redo; undoing a
colleague's change; a longer window; Undo on the edit forms; Undo on
one row of a bulk action, on an engineer's availability, on the engineer's Start, and on removing a
unit's document, all of which can follow. Restoring for up to a month is
[recently-deleted.md](recently-deleted.md).

## What became of the review's findings

Two rounds. Both prefer real deletes to hidden ones. After the first revision Fable called it ready with
three small changes, and Astra not yet; what both still asked is in, except the last three points below. Two
first-round rejections were wrong and are withdrawn: the split line and the missing materials part. Taken over: the pinned
version, the undo that reads its rows before it gives up the step, deletes that must be undoable or
don't happen, one expiry per token, the other readers of the log, the list of hooks, the exact driver
calls, `contract_equipment`, file cleanup outside the sweep, and an honest escrow table.

Back in, though it was dropped earlier: an undo is refused when a module was switched on or off in
between. Both reviewers showed that a restored order would otherwise be left with the wrong stock.

Not taken over, and why:

- **A receipt from the logger for each change** (Astra 2). Reading the entries themselves tells the
  same, without changing 117 callers.
- **An input schema on each operation** (Fable 8). Only escrow reads a stored input. It adds one for the
  operations it takes, which is one at first.
- **The click's moment through `apply` now** (Astra 17). An optional argument can be added when
  something waits.
- **A check on every reference without a foreign key** (Astra 6). Deleting leaves those as they are
  today, and restoring brings back the same id.
- **Blocking the undo of a completion that had a follow-up order** (Astra 16). The follow-up is an
  order of its own, and setting the status back by hand leaves it too.
- **A renewable deadline and a claim on the whole token** (Astra, round 2). Steps without an expiry go
  after ten minutes and each step is claimed by itself, which is enough for changes this small.
- **Checking for a second open breakdown when an order comes back** (Astra, round 2). If the door
  reported one again within those 30 seconds, the planner sees two orders and removes one.
- **Checking the stock before a delete without a dialog** (Astra, round 2). It only matters for an order
  that held no stock because materials was off for a while; its undo can then be refused for a
  shortage.
