# Extras for the undo plan, and deletes kept for a month (Fable)

Against `docs/plans/undo-groundwork.md` at `d4152e4c` and `develop` at `62e91c13`. "Checked" means I
read the code named. I ran nothing. Effort: S is under half a day of agent work, M a day, L more.

## Part 1: extras, best first

### 1. Say why there's no Undo (S, in Task 2 and Task 3)

A planner sees "Cancelled. Can't be undone: the customer was told" instead of a toast that
sometimes has a button and sometimes doesn't. Both reviews named that unpredictability as the
design's likeliest disappointment. Builds on `Applied.undoable` and the toast's "Undo covers 39 of
40". To build: `undoable` becomes `true` or a reason (a message key), `UndoOffer` carries the
reasons of the rows left out, one line in the toast, four messages. Risk: a long toast for a mixed
bulk; show the first reason and a count.

### 2. Undo survives a reload (S, in Task 3)

A planner who reloads, or whose tab crashed, still gets the 30 seconds. On the old branch the token
lived in the toast only, because the server kept nothing; now it keeps `undo_step` with `userId`
and `expiresAt`. To build: a query "my open offers" (token, label, seconds left), asked once when
the shell loads, which shows the toasts again with the time left. Risk: a toast for a change made
in another tab, which is still the user's own.

### 3. A refused save says what changed (S, in Task 1)

"Changed by Jan since you opened this: Status, Engineer" instead of only a name, so the planner
knows whether their edit still stands before reloading. Builds on the entries `refuseIfChanged()`
already reads, and on `describeChanges()` and `fieldLabel()` (`src/lib/activity/format.ts:101,
:169`, checked), which the history card uses. To build: the changed fields of the entries newer
than the form's version, added to the message. Risk: a module's field without a label shows a
made-up one, as the history does today.

### 4. One generic operation for every `defineRemoval()` (M, after Task 6)

- **Who gets what:** every delete made through the kit can be undone, not only orders and units:
  customers, engineers, categories, contracts, materials, the shop's categories. A module's delete
  gets Undo without the module writing anything, which is goals 2 and 3 at once.
- **Builds on:** `captureRows()` works from the schema for any table (plan, Task 5).
  `defineRemoval()` is the one way to remove a record, with 7 definitions on `develop`, 3 of them in
  modules (checked), and `deleteAndLog()` has 13 more callers for parts.
- **To build:** an operation `record.delete` with input `{ type, id }` that `defineRemoval()` makes
  for each rule; `isNewest()` for types beyond the four (entries about the record itself); the
  closure spec widened to those tables, which is the "every table" spec the plan narrowed. Pages
  adopt the dialog-free delete one at a time. Orders keep their own operation, because of the
  stock.
- **Risk:** a removal whose `before` or `afterwards` does something no foreign key shows: each
  needs its round trip before it joins. Part 2 needs this extra.

### 5. Count what undo does (S, in Task 2)

Evert, as the developer, learns which operations are offered, undone and refused, and why; nobody
has usage data for this feature. Builds on `src/lib/server/logs/` (`log.ts`, `counts.ts`, checked).
To build: one log line per offer, undo and refusal (operation, records, reason), no table. Risk:
none; keep record labels out of it.

### 6. Redo (S to M, after the plan)

"Undone · Redo" for the planner who undid the wrong thing. Redo is `runOperation(operation, input)`
again, a new change with its own Undo. To build: `input` kept on `undo_step` (the plan stores
`state` only) a little past the undo, a `redo` command, a second button. Risk: it reverses an
earlier decision (no redo, Q6 of the first design). Storing `input` helps escrow too.

### 7. Undo for the engineer's Start (M, after the plan)

An engineer who taps Start on the wrong job takes it back instead of calling the office. Builds on
`restoreDecision()` (Task 4). To build: `start` as an operation, an `undo` command behind
`forEngineers` scoped by `engineerOrder()`, the toast in the field shell. "On the way" stays
without Undo: it tells the customer. Risk: a second entrance needs its own tenancy and scope tests.

### Considered and dropped

- Merging a refused save with the latest version, field by field: valuable, but L and easy to get wrong.
- Undo on creating a record: the delete is one click away and now asks nothing.
- A generic "set these columns" operation for modules, and a wiki table from `operations()`: both
  are in the escrow table already.

## Part 2: every delete recoverable for a month

### The three ways

**(a) `deletedAt` on every deletable table.** Restoring is trivial and exact, and a migration
changes kept rows along with the rest, which is its one real advantage. Against it:

- Every read of every such table must leave the rows out, the modules' included. The old branch
  needed 13 hand-written exceptions and a guard spec for two tables, and still leaked through child
  tables. For a month, a leak is a deleted order in a report, not a 30-second flicker. This is
  goal 2 lost: each module owes filtering.
- Children stay in place, so either they are marked too (and a restore must know which went with
  which parent) or they hold their parent, which then can't be deleted for a month.
- Unique values stay taken for a month (a serial number, a customer's code, a category's name),
  unless every unique index becomes partial, by migration, in both streams.
- The cleanup is a purge that must succeed, which is the job that failed on the old branch.

**(b) The plan's kept rows, kept a month.** Reads don't change and modules owe nothing. A month
adds problems 30 seconds didn't have; each has an answer:

| A month changes     | What happens                                                                                                                                                                                   | Answer                                                                                                                                                                                                        |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Migrations          | A kept row is JSON by column name. A new required column, a renamed or dropped one: the insert fails or restores wrongly. This project ships often, so most month-old copies cross a migration | Store each captured table's column list with the step. Restore when they're equal; allow a new column that has a default or may be null; refuse otherwise, saying which table changed                         |
| Ids                 | Never given out again (`AUTOINCREMENT`, `columns.ts:52`)                                                                                                                                       | Nothing                                                                                                                                                                                                       |
| Numbers             | `nextNumber()` counts kept rows, so a deleted order's number stays reserved a month                                                                                                            | Fine: a gap, never a clash                                                                                                                                                                                    |
| Other unique values | Not reserved. The serial number may be taken by then                                                                                                                                           | Refuse, naming the clash. Letting customer service change the value on restore is later work                                                                                                                  |
| Stock               | The delete returned it. Restore takes it again, at today's level                                                                                                                               | Refuse on a shortage, as the 30-second undo does                                                                                                                                                              |
| Modules changed     | Likely after a month; the 30-second rule refuses on any change                                                                                                                                 | Don't apply that rule here. Rows of a module that's off come back as they were; the hooks of modules that are on run. Materials already puts an order right at its next move (`stock.ts`, `moveOrderStock()`) |
| Deleted parents     | The customer went since: the foreign key refuses                                                                                                                                               | If the parent is kept too, say "restore customer X first"                                                                                                                                                     |
| Cleared references  | A dock's door was given another unit                                                                                                                                                           | The plan's rule holds: only while it's still empty                                                                                                                                                            |
| Privacy             | A deleted customer's or engineer's personal data, and signatures, stay a month in `undo_row` and in file storage                                                                               | Say so in the privacy text. Give managers "Delete for good" on a kept record, for an erasure request. (a) has the same duty                                                                                   |
| Size                | Only deleted rows, once. Signatures are the big values. A bulk delete of 500 orders is megabytes, not gigabytes                                                                                | No limit in sight. Assumed, not measured: a Durable Object's SQLite allows 10 GB and 2 MB a row                                                                                                               |
| Who restores        | Not the toast: the author's Undo stays 35 seconds                                                                                                                                              | A "Recently deleted" page for managers (`forManagers`), in their tenant; operators through the ops pages (`forDevelopers`). A restore logs its own entry, by whoever did it                                   |

**(c) Anything better?** Backups bring the whole database back, with every later change undone, not
one order. A last resort, not this feature. I know no fourth way that leaves reads and modules alone.

### Recommendation: (b)

It gives customer service the month without touching a single read, and it reuses what the plan
builds: the copy, the restore, the held file keys and the daily run (no new cron is needed). Its
price is the migration check, which (a) gets for free. I'd still choose it, because (a)'s price is
paid by every query and every module for ever, and (b)'s by one function.

Two honest limits: a restore after a month is "as close as today allows" (today's stock, today's
modules), not exact; and a copy that crossed an incompatible migration is lost, which the page must
say.

"Every delete" needs extra 4 first, since the plan covers orders and units only.

### Changes to the plan's text

- **Global Constraints:** "A step that holds rows is kept 30 days (`KEPT_DAYS`), others a minute.
  The author's Undo is 35 seconds either way. The daily run deletes what's past its date."
- **`undo_step`:** add `keptUntil` and `shape` (json: each captured table's columns); index
  `(organization_id, keptUntil)`.
- **Decisions, "Costs, accepted":** files stay as long as their rows are kept, up to 30 days, not
  two days. Numbers of deleted orders stay reserved that long. Personal data of a deleted record
  stays that long, unless a manager deletes it for good.
- **Task 5:** `restoreRows()` compares `shape` with the schema and refuses a table that changed
  incompatibly. Spec: a column added with a default restores; a required one without refuses.
- **New Task 9, "Recently deleted":** the manager's page (what, who, when, how long it's kept),
  Restore without `isNewest()` and without the modules rule, its own log entry and message when
  refused, "Delete for good", the ops view, and isolation tests (South can't see or restore
  North's). Wiki page and Dutch twin.
  Take "a visible trash" out of "Not in this plan".

### Effort

`keptUntil` with the cleanup: S. `shape` and its refusal: S to M. Restore for managers with its log
entry and tests: M. The page, "Delete for good", the ops view and wiki: M. Extra 4: M, plus S per
page that drops its dialog. About three days of agent work on top of the plan, after Task 6, with
Tasks 1 to 8 unchanged. `keptUntil` and `shape` are worth doing inside the plan even if the page
waits: adding them later is a migration over kept rows.
